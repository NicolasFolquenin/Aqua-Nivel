import { Router } from 'express';
import { MongoServerError, ObjectId } from 'mongodb';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { condominiumsCol, usersCol } from '../../db/mongo.js';
import type { UserDoc } from '../../db/types.js';
import { requireAdmin, requireAuth, revokeUserSessions, toPublicUser } from '../../lib/auth.js';
import { HttpError, validate } from '../../lib/http.js';
import { hashPassword, PASSWORD_MIN_LENGTH } from '../../lib/password.js';
import { emailSchema, objectIdSchema } from '../../lib/validation.js';

export const usersRouter = Router();
usersRouter.use(requireAuth, requireAdmin);

const password = z.string().min(PASSWORD_MIN_LENGTH, `Mínimo de ${PASSWORD_MIN_LENGTH} caracteres`).max(200);

const createUserSchema = z
  .object({
    email: emailSchema,
    name: z.string().trim().min(1).max(100),
    password,
    role: z.enum(['admin', 'member']).default('member'),
    position: z.string().trim().max(60).default(''),
    condominium_ids: z.array(objectIdSchema).max(200).default([]),
  })
  .strict();

const updateUserSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    role: z.enum(['admin', 'member']).optional(),
    position: z.string().trim().max(60).optional(),
    condominium_ids: z.array(objectIdSchema).max(200).optional(),
    active: z.boolean().optional(),
    /** Redefinição de senha pelo admin. */
    password: password.optional(),
  })
  .strict();

async function assertCondominiumsExist(ids: ObjectId[]) {
  if (ids.length === 0) return;
  const found = await condominiumsCol().countDocuments({ _id: { $in: ids } });
  if (found !== new Set(ids.map(String)).size) throw new HttpError(400, 'Condomínio inexistente na lista');
}

usersRouter.get('/', async (_req, res) => {
  const users = await usersCol().find().sort({ name: 1 }).toArray();
  res.json({ users: users.map(toPublicUser) });
});

usersRouter.post('/', async (req, res) => {
  const input = validate(createUserSchema, req.body);
  await assertCondominiumsExist(input.condominium_ids);
  const now = new Date();
  const doc: UserDoc = {
    email: input.email,
    name: input.name,
    password_hash: await hashPassword(input.password),
    role: input.role,
    position: input.position,
    condominium_ids: input.condominium_ids,
    active: true,
    last_login_at: null,
    created_at: now,
    updated_at: now,
  };
  try {
    const { insertedId } = await usersCol().insertOne(doc);
    res.status(201).json({ user: toPublicUser({ ...doc, _id: insertedId }) });
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) {
      throw new HttpError(409, 'Já existe um usuário com este e-mail', { fieldErrors: { email: ['E-mail já cadastrado'] } });
    }
    throw err;
  }
});

usersRouter.patch('/:id', async (req, res) => {
  const id = validate(objectIdSchema, req.params.id);
  const input = validate(updateUserSchema, req.body);
  const target = await usersCol().findOne({ _id: id });
  if (!target) throw new HttpError(404, 'Usuário não encontrado');

  // Evita que o sistema fique sem nenhum administrador ativo.
  const losesAdmin = target.role === 'admin' && (input.role === 'member' || input.active === false);
  if (losesAdmin && (await usersCol().countDocuments({ role: 'admin', active: true })) <= 1) {
    throw new HttpError(400, 'Este é o último administrador ativo');
  }
  if (input.condominium_ids) await assertCondominiumsExist(input.condominium_ids);

  const { password: newPassword, ...rest } = input;
  const set: Partial<UserDoc> = { ...rest, updated_at: new Date() };
  if (newPassword) set.password_hash = await hashPassword(newPassword);

  const updated = await usersCol().findOneAndUpdate({ _id: id }, { $set: set }, { returnDocument: 'after' });
  if (!updated) throw new HttpError(404, 'Usuário não encontrado');

  // Senha redefinida ou acesso retirado: derruba as sessões abertas desse usuário.
  if (newPassword || input.active === false) await revokeUserSessions(id);
  res.json({ user: toPublicUser(updated) });
});

/** Cria o primeiro administrador a partir de ADMIN_EMAIL/ADMIN_PASSWORD, se ainda não houver nenhum. */
export async function bootstrapAdmin(): Promise<void> {
  if (await usersCol().countDocuments({ role: 'admin' })) return;
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
    console.warn('[auth] Nenhum administrador cadastrado. Defina ADMIN_EMAIL e ADMIN_PASSWORD e reinicie.');
    return;
  }
  if (env.ADMIN_PASSWORD.length < PASSWORD_MIN_LENGTH) {
    console.error(`[auth] ADMIN_PASSWORD precisa de ao menos ${PASSWORD_MIN_LENGTH} caracteres.`);
    return;
  }
  const email = env.ADMIN_EMAIL.trim().toLowerCase();
  if (await usersCol().findOne({ email })) {
    console.error(`[auth] ${email} já existe como usuário comum. Use outro ADMIN_EMAIL.`);
    return;
  }
  const now = new Date();
  await usersCol().insertOne({
    email,
    name: 'Administrador',
    password_hash: await hashPassword(env.ADMIN_PASSWORD),
    role: 'admin',
    position: 'Instalador',
    condominium_ids: [],
    active: true,
    last_login_at: null,
    created_at: now,
    updated_at: now,
  });
  console.log(`[auth] Administrador inicial criado: ${env.ADMIN_EMAIL}`);
}
