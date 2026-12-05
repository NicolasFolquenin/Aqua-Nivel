import { createHash, randomBytes } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import { ObjectId, type WithId } from 'mongodb';
import { env, isProduction } from '../config/env.js';
import { sessionsCol, usersCol } from '../db/mongo.js';
import type { UserDoc } from '../db/types.js';
import { HttpError } from './http.js';

export const SESSION_COOKIE = 'an_session';

export type AuthUser = WithId<UserDoc>;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of header?.split(';') ?? []) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

function cookieOptions(maxAgeMs: number) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeMs,
  };
}

/** Cria a sessão no banco e grava o cookie. O token só existe no cookie; o banco guarda o hash. */
export async function startSession(res: Response, userId: ObjectId): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const maxAge = env.SESSION_DAYS * 86_400_000;
  const now = new Date();
  await sessionsCol().insertOne({
    _id: sha256(token),
    user_id: userId,
    created_at: now,
    expires_at: new Date(now.getTime() + maxAge),
  });
  res.cookie(SESSION_COOKIE, token, cookieOptions(maxAge));
}

export async function endSession(req: Request, res: Response): Promise<void> {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) await sessionsCol().deleteOne({ _id: sha256(token) });
  res.clearCookie(SESSION_COOKIE, { ...cookieOptions(0), maxAge: undefined });
}

/** Derruba todas as sessões de um usuário (troca/reset de senha, desativação). */
export async function revokeUserSessions(userId: ObjectId, exceptToken?: string): Promise<void> {
  await sessionsCol().deleteMany({
    user_id: userId,
    ...(exceptToken ? { _id: { $ne: sha256(exceptToken) } } : {}),
  });
}

export const currentToken = (req: Request) => parseCookies(req.headers.cookie)[SESSION_COOKIE];

/** Exige login. Carrega o usuário em req.user. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = currentToken(req);
  if (!token) throw new HttpError(401, 'Faça login para continuar');

  const session = await sessionsCol().findOne({ _id: sha256(token) });
  if (!session || session.expires_at < new Date()) {
    throw new HttpError(401, 'Sessão expirada. Faça login novamente');
  }
  const user = await usersCol().findOne({ _id: session.user_id });
  if (!user || !user.active) throw new HttpError(401, 'Usuário sem acesso');

  req.user = user;
  next();
};

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (req.user?.role !== 'admin') throw new HttpError(403, 'Apenas administradores');
  next();
};

export const isAdmin = (user: AuthUser) => user.role === 'admin';

/** Condomínios visíveis para o usuário (null = todos, para admin). */
export function visibleCondominiumIds(user: AuthUser): ObjectId[] | null {
  return isAdmin(user) ? null : user.condominium_ids;
}

export function canAccessCondominium(user: AuthUser, condominiumId: ObjectId | null): boolean {
  if (isAdmin(user)) return true;
  if (!condominiumId) return false;
  return user.condominium_ids.some((id) => id.equals(condominiumId));
}

/** Para o front: nunca expõe o hash da senha. */
export function toPublicUser(user: WithId<UserDoc>) {
  return {
    id: user._id.toHexString(),
    email: user.email,
    name: user.name,
    role: user.role,
    position: user.position,
    condominium_ids: user.condominium_ids.map((id) => id.toHexString()),
    active: user.active,
    last_login_at: user.last_login_at,
    created_at: user.created_at,
  };
}
