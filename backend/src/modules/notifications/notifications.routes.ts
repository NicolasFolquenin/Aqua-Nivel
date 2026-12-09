import { Router } from 'express';
import { z } from 'zod';
import { pushSubscriptionsCol, usersCol } from '../../db/mongo.js';
import { DEFAULT_NOTIFY } from '../../db/types.js';
import { requireAuth } from '../../lib/auth.js';
import { HttpError, validate } from '../../lib/http.js';
import { sendPush, vapidPublicKey } from '../../lib/push.js';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000).startsWith('https://'),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth: z.string().min(1).max(100),
  }),
});

const prefsSchema = z
  .object({
    critical: z.boolean(),
    low: z.boolean(),
    offline: z.boolean(),
  })
  .partial()
  .strict();

/** Chave pública que o navegador usa para criar a inscrição. */
notificationsRouter.get('/vapid-public-key', (_req, res) => {
  res.json({ public_key: vapidPublicKey() });
});

/** Cadastra (ou transfere para o usuário atual) a inscrição deste aparelho. */
notificationsRouter.post('/subscriptions', async (req, res) => {
  const sub = validate(subscriptionSchema, req.body);
  const now = new Date();
  await pushSubscriptionsCol().updateOne(
    { endpoint: sub.endpoint },
    {
      $set: { user_id: req.user!._id, keys: sub.keys, user_agent: String(req.headers['user-agent'] ?? '').slice(0, 300) },
      $setOnInsert: { created_at: now, last_success_at: null },
    },
    { upsert: true },
  );
  res.status(204).end();
});

/** Remove a inscrição deste aparelho (desativar notificações ou sair). */
notificationsRouter.delete('/subscriptions', async (req, res) => {
  const { endpoint } = validate(z.object({ endpoint: z.string().max(1000) }), req.body);
  await pushSubscriptionsCol().deleteOne({ endpoint, user_id: req.user!._id });
  res.status(204).end();
});

notificationsRouter.get('/preferences', async (req, res) => {
  res.json({ preferences: { ...DEFAULT_NOTIFY, ...req.user!.notify } });
});

notificationsRouter.patch('/preferences', async (req, res) => {
  const patch = validate(prefsSchema, req.body);
  const preferences = { ...DEFAULT_NOTIFY, ...req.user!.notify, ...patch };
  await usersCol().updateOne({ _id: req.user!._id }, { $set: { notify: preferences, updated_at: new Date() } });
  res.json({ preferences });
});

/** Manda uma notificação de teste para os aparelhos do próprio usuário. */
notificationsRouter.post('/test', async (req, res) => {
  const sent = await sendPush([req.user!._id], {
    title: 'AquaNível',
    body: 'Notificações ativadas! Você vai ser avisado quando uma caixa precisar de atenção.',
    url: '/#/',
    tag: 'teste',
  });
  if (!sent) throw new HttpError(409, 'Nenhum aparelho ativo para receber. Ative as notificações neste aparelho e tente de novo.');
  res.json({ sent });
});
