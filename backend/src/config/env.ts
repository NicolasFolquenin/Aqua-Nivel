import 'dotenv/config';
import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3333),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017'),
  MONGODB_DB: z.string().min(1).default('caixa_dagua'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  OFFLINE_AFTER_MINUTES: z.coerce.number().positive().default(10),
  TELEMETRY_RETENTION_DAYS: z.coerce.number().int().min(0).default(0),

  /** Duração da sessão de login, em dias. */
  SESSION_DAYS: z.coerce.number().positive().default(30),
  /** Atrás de proxy reverso (Caddy): usa X-Forwarded-For para identificar o IP do cliente. */
  TRUST_PROXY: bool,
  /**
   * Primeiro administrador: criado na inicialização se ainda não existir nenhum admin.
   * Depois do primeiro login, troque a senha pelo sistema e remova a variável.
   */
  ADMIN_EMAIL: z.string().email().optional().or(z.literal('').transform(() => undefined)),
  ADMIN_PASSWORD: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Variáveis de ambiente inválidas:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';

/** `*` libera qualquer origem; caso contrário, lista separada por vírgulas. */
export const corsOrigins: string[] | '*' =
  env.CORS_ORIGIN.trim() === '*'
    ? '*'
    : env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean);
