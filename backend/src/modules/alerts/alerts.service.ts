import type { ObjectId, WithId } from 'mongodb';
import { env } from '../../config/env.js';
import { condominiumsCol, devicesCol, usersCol } from '../../db/mongo.js';
import { DEFAULT_NOTIFY, type AlertLevel, type DeviceDoc, type NotifyPrefs } from '../../db/types.js';
import { sendPush } from '../../lib/push.js';

/*
 * Regras das notificações:
 *  - Nível: avisa quando a caixa entra em "baixo" (≤ 40%) ou "crítico" (≤ 20%), e quando sai
 *    do crítico (voltou a encher). Há uma folga (histerese) de 5 pontos para sair de um estado,
 *    para o sensor oscilando em 20%/21% não gerar uma notificação a cada leitura.
 *  - Sensor: avisa quando fica mais de OFFLINE_AFTER_MINUTES sem enviar e quando volta.
 *  - Cada aviso vai para quem tem acesso à caixa (admins e usuários do local) e marcou aquele
 *    tipo de notificação.
 */

export const LOW = 40;
export const CRITICAL = 20;
const HYSTERESIS = 5;

/** Novo estado de alerta a partir do nível atual e do estado anterior. */
export function nextLevelState(pct: number, prev: AlertLevel = 'ok'): AlertLevel {
  if (pct <= CRITICAL) return 'critico';
  if (prev === 'critico' && pct <= CRITICAL + HYSTERESIS) return 'critico';
  if (pct <= LOW) return 'baixo';
  if (prev !== 'ok' && pct <= LOW + HYSTERESIS) return 'baixo';
  return 'ok';
}

type Kind = keyof NotifyPrefs;

/** O que avisar numa mudança de estado de nível (ou nada). */
export function levelNotice(prev: AlertLevel, next: AlertLevel): { kind: Kind; what: 'critico' | 'baixo' | 'subindo' } | null {
  if (prev === next) return null;
  if (next === 'critico') return { kind: 'critical', what: 'critico' };
  if (next === 'baixo' && prev === 'ok') return { kind: 'low', what: 'baixo' };
  // Saiu do crítico (subindo): quem recebeu o alerta crítico fica sabendo que voltou a encher.
  if (prev === 'critico') return { kind: 'critical', what: 'subindo' };
  // baixo → ok: melhorou, mas não vale interromper ninguém.
  return null;
}

async function recipients(device: DeviceDoc, kind: Kind): Promise<ObjectId[]> {
  const users = await usersCol()
    .find(
      {
        active: true,
        $or: [{ role: 'admin' }, ...(device.condominium_id ? [{ condominium_ids: device.condominium_id }] : [])],
      },
      { projection: { notify: 1 } },
    )
    .toArray();
  return users.filter((u) => ({ ...DEFAULT_NOTIFY, ...u.notify })[kind]).map((u) => u._id);
}

async function deviceLabel(device: DeviceDoc) {
  const place = device.condominium_id ? await condominiumsCol().findOne({ _id: device.condominium_id }, { projection: { name: 1 } }) : null;
  return {
    name: [device.tower, device.name].filter(Boolean).join(' · '),
    place: place?.name ?? '',
    url: `/#/caixa/${encodeURIComponent(device.device_id)}`,
  };
}

const liters = (v: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(v);
const pctText = (v: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(v);

async function notify(device: DeviceDoc, kind: Kind, title: (name: string) => string, body: string, tag: string) {
  const to = await recipients(device, kind);
  if (!to.length) return;
  const label = await deviceLabel(device);
  await sendPush(to, {
    title: title(label.name),
    body: [body, label.place].filter(Boolean).join(' · '),
    url: label.url,
    tag: `${tag}-${device.device_id}`,
  });
}

/**
 * Chamado a cada leitura recebida. Não lança erro: uma falha no envio de notificação
 * nunca pode fazer o ESP32 receber erro na telemetria.
 */
export async function handleReading(device: WithId<DeviceDoc>, level: { level_percent: number; volume_liters: number }) {
  try {
    // Sensor voltou a comunicar.
    if (device.alert_offline) {
      const { modifiedCount } = await devicesCol().updateOne({ _id: device._id, alert_offline: true }, { $set: { alert_offline: false } });
      if (modifiedCount) await notify(device, 'offline', (n) => `${n}: sensor voltou`, 'Voltou a enviar leituras.', 'sensor');
    }

    // Sem calibração do 100% ainda, o percentual não é confiável: não avisa nível.
    if (device.calibration_pending) return;

    const prev = device.alert_level ?? 'ok';
    const next = nextLevelState(level.level_percent, prev);
    if (next === prev) return;

    // Filtro com o estado anterior: duas leituras simultâneas não geram aviso duplicado.
    const { modifiedCount } = await devicesCol().updateOne(
      { _id: device._id, alert_level: device.alert_level ?? { $nin: ['baixo', 'critico'] } },
      { $set: { alert_level: next } },
    );
    const notice = modifiedCount ? levelNotice(prev, next) : null;
    if (!notice) return;

    const detail = `${pctText(level.level_percent)}% · ${liters(level.volume_liters)} L de ${liters(device.max_volume_liters)} L`;
    if (notice.what === 'critico') await notify(device, notice.kind, (n) => `⚠️ ${n}: nível crítico`, detail, 'nivel');
    else if (notice.what === 'baixo') await notify(device, notice.kind, (n) => `${n}: nível baixo`, detail, 'nivel');
    else await notify(device, notice.kind, (n) => `${n}: voltou a encher`, detail, 'nivel');
  } catch (err) {
    console.warn('[alertas] falha ao processar leitura:', err instanceof Error ? err.message : err);
  }
}

/** Procura sensores que pararam de enviar e avisa uma vez por parada. */
export async function checkOffline(now = new Date()) {
  const limit = new Date(now.getTime() - env.OFFLINE_AFTER_MINUTES * 60_000);
  const stale = await devicesCol()
    .find({ last_seen_at: { $ne: null, $lt: limit }, alert_offline: { $ne: true } })
    .toArray();

  for (const device of stale) {
    const { modifiedCount } = await devicesCol().updateOne(
      { _id: device._id, alert_offline: { $ne: true }, last_seen_at: device.last_seen_at },
      { $set: { alert_offline: true } },
    );
    if (!modifiedCount) continue;
    const minutes = Math.round((now.getTime() - device.last_seen_at!.getTime()) / 60_000);
    // Parado há mais de um dia (ex.: sensor desativado antes deste recurso existir): só marca.
    if (minutes > 24 * 60) continue;
    await notify(device, 'offline', (n) => `${n}: sensor sem comunicação`, `Sem leituras há ${minutes} min. Verifique a energia e o Wi-Fi.`, 'sensor');
  }
}

let timer: NodeJS.Timeout | null = null;

export function startAlertLoop() {
  const run = () =>
    checkOffline().catch((err) => console.warn('[alertas] falha na verificação de sensores:', err instanceof Error ? err.message : err));
  timer = setInterval(run, 60_000);
  timer.unref();
  void run();
}

export function stopAlertLoop() {
  if (timer) clearInterval(timer);
  timer = null;
}
