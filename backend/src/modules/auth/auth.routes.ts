import { Router } from 'express';
import { z } from 'zod';
import { usersCol } from '../../db/mongo.js';
import {
  currentToken,
  endSession,
  requireAuth,
  revokeUserSessions,
  startSession,
  toPublicUser,
} from '../../lib/auth.js';
import { HttpError, validate } from '../../lib/http.js';
import { getDummyHash, hashPassword, PASSWORD_MIN_LENGTH, verifyPassword } from '../../lib/password.js';
import { createRateLimiter } from '../../lib/rateLimit.js';
import { emailSchema } from '../../lib/validation.js';

export const authRouter = Router();

// 10 tentativas erradas por IP+e-mail a cada 15 min, e 50 por IP (vários e-mails).
const perAccount = createRateLimiter({ max: 10, windowMs: 15 * 60_000 });
const perIp = createRateLimiter({ max: 50, windowMs: 15 * 60_000 });

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
});

authRouter.post('/login', async (req, res) => {
  const { email, password } = validate(loginSchema, req.body);
  const ip = req.ip ?? 'unknown';
  const accountKey = `${ip}|${email}`;
  perIp.check(ip);
  perAccount.check(accountKey);

  const user = await usersCol().findOne({ email });
  // Sempre roda o scrypt, exista ou não o usuário, para não vazar e-mails cadastrados pelo tempo.
  const ok = await verifyPassword(password, user?.password_hash ?? (await getDummyHash()));

  if (!user || !ok || !user.active) {
    perIp.fail(ip);
    perAccount.fail(accountKey);
    throw new HttpError(401, 'E-mail ou senha incorretos');
  }

  perAccount.reset(accountKey);
  const now = new Date();
  await usersCol().updateOne({ _id: user._id }, { $set: { last_login_at: now } });
  await startSession(res, user._id);
  res.json({ user: toPublicUser({ ...user, last_login_at: now }) });
});

authRouter.post('/logout', async (req, res) => {
  await endSession(req, res);
  res.status(204).end();
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: toPublicUser(req.user!) });
});

const changePasswordSchema = z.object({
  current_password: z.string().min(1).max(200),
  new_password: z.string().min(PASSWORD_MIN_LENGTH, `Mínimo de ${PASSWORD_MIN_LENGTH} caracteres`).max(200),
});

authRouter.post('/password', requireAuth, async (req, res) => {
  const input = validate(changePasswordSchema, req.body);
  const user = req.user!;
  if (!(await verifyPassword(input.current_password, user.password_hash))) {
    throw new HttpError(400, 'Senha atual incorreta', { fieldErrors: { current_password: ['Senha atual incorreta'] } });
  }
  await usersCol().updateOne(
    { _id: user._id },
    { $set: { password_hash: await hashPassword(input.new_password), updated_at: new Date() } },
  );
  // Mantém esta sessão e encerra as demais (outros aparelhos).
  await revokeUserSessions(user._id, currentToken(req));
  res.status(204).end();
});
