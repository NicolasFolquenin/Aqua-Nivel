import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** Gera uma chave aleatória (32 bytes, base64url ≈ 43 caracteres). */
export function generateApiKey(): string {
  return randomBytes(32).toString('base64url');
}

export function hashApiKey(apiKey: string): string {
  return createHash('sha256').update(apiKey, 'utf8').digest('hex');
}

/** Comparação em tempo constante para não vazar informação por timing. */
export function verifyApiKey(apiKey: string, storedHash: string): boolean {
  const a = Buffer.from(hashApiKey(apiKey), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
