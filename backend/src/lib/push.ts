import type { ObjectId } from 'mongodb';
import webpush, { WebPushError } from 'web-push';
import { corsOrigins } from '../config/env.js';
import { pushSubscriptionsCol, settingsCol } from '../db/mongo.js';

/**
 * Notificações Web Push (padrão dos navegadores: Chrome/Android, Edge, Firefox e iPhone com
 * o app instalado na tela de início). Não depende de Firebase nem de serviço pago.
 *
 * As chaves VAPID identificam este servidor para os serviços de push. São geradas na primeira
 * execução e guardadas no banco (coleção "settings"), que fica no volume do Docker: trocar as
 * chaves invalidaria todas as inscrições existentes.
 */

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

let vapid: VapidKeys | null = null;

export async function initPush(): Promise<void> {
  const saved = await settingsCol().findOne({ _id: 'vapid' });
  if (saved) {
    vapid = saved.value as VapidKeys;
  } else {
    vapid = webpush.generateVAPIDKeys();
    // upsert: se duas instâncias subirem juntas, fica valendo a primeira gravada.
    await settingsCol().updateOne(
      { _id: 'vapid' },
      { $setOnInsert: { value: vapid, created_at: new Date() } },
      { upsert: true },
    );
    vapid = ((await settingsCol().findOne({ _id: 'vapid' }))?.value as VapidKeys) ?? vapid;
    console.log('[push] chaves VAPID geradas');
  }
  // "subject" é o contato do servidor para os serviços de push: usamos o endereço do site.
  const subject = corsOrigins !== '*' && corsOrigins[0]?.startsWith('https://') ? corsOrigins[0] : 'https://aquanivel.norum.com.br';
  webpush.setVapidDetails(subject, vapid.publicKey, vapid.privateKey);
}

export function vapidPublicKey(): string {
  if (!vapid) throw new Error('Push não inicializado');
  return vapid.publicKey;
}

export interface PushMessage {
  title: string;
  body: string;
  /** Endereço aberto ao tocar na notificação (ex.: "/#/caixa/torre-a-sup1"). */
  url: string;
  /** Notificações com a mesma tag se substituem no celular (não empilham). */
  tag: string;
}

/** Envia para todos os aparelhos dos usuários indicados. Devolve quantos receberam. */
export async function sendPush(userIds: ObjectId[], message: PushMessage): Promise<number> {
  if (!vapid || userIds.length === 0) return 0;
  const subs = await pushSubscriptionsCol().find({ user_id: { $in: userIds } }).toArray();
  const payload = JSON.stringify(message);

  const results = await Promise.all(
    subs.map(async (sub) => {
      try {
        // TTL de 6 h: se o celular estiver desligado mais que isso, o aviso perde o sentido.
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, { TTL: 6 * 3600, urgency: 'high' });
        await pushSubscriptionsCol().updateOne({ _id: sub._id }, { $set: { last_success_at: new Date() } });
        return true;
      } catch (err) {
        // 404/410: o navegador cancelou a inscrição (app desinstalado, permissão revogada…).
        if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) {
          await pushSubscriptionsCol().deleteOne({ _id: sub._id });
        } else {
          console.warn('[push] falha ao enviar:', err instanceof Error ? err.message : err);
        }
        return false;
      }
    }),
  );
  return results.filter(Boolean).length;
}
