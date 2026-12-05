import { HttpError } from './http.js';

/**
 * Limitador simples em memória (uma instância da API). Suficiente para frear
 * força bruta no login; com várias instâncias, trocar por Redis.
 */
export function createRateLimiter({ max, windowMs }: { max: number; windowMs: number }) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  setInterval(() => {
    const now = Date.now();
    for (const [key, v] of hits) if (v.resetAt <= now) hits.delete(key);
  }, windowMs).unref();

  return {
    /** Lança 429 se a chave estourou o limite. */
    check(key: string) {
      const entry = hits.get(key);
      if (entry && entry.resetAt > Date.now() && entry.count >= max) {
        const minutes = Math.ceil((entry.resetAt - Date.now()) / 60_000);
        throw new HttpError(429, `Muitas tentativas. Tente novamente em ${minutes} min`);
      }
    },
    fail(key: string) {
      const now = Date.now();
      const entry = hits.get(key);
      if (!entry || entry.resetAt <= now) hits.set(key, { count: 1, resetAt: now + windowMs });
      else entry.count += 1;
    },
    reset(key: string) {
      hits.delete(key);
    },
  };
}
