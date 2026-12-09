import cors from 'cors';
import express from 'express';
import { corsOrigins, env } from './config/env.js';
import { pingMongo } from './db/mongo.js';
import { errorHandler, notFoundHandler } from './lib/http.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { condominiumsRouter } from './modules/condominiums/condominiums.routes.js';
import { deviceRouter } from './modules/devices/device.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { telemetryRouter } from './modules/telemetry/telemetry.routes.js';
import { usersRouter } from './modules/users/users.routes.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Atrás de proxies (Caddy e, às vezes, o proxy da VPS), req.ip passa a ser o IP real do
  // cliente (usado no limite de tentativas de login). Confia só em proxies de rede privada:
  // o primeiro IP público da direita para a esquerda no X-Forwarded-For é o do cliente.
  if (env.TRUST_PROXY) app.set('trust proxy', 'loopback, linklocal, uniquelocal');

  // credentials: o navegador envia o cookie de sessão quando o front roda em outra origem (dev).
  app.use(cors({ origin: corsOrigins === '*' ? true : corsOrigins, credentials: true }));
  app.use(express.json({ limit: '10kb' }));

  // CSRF: requisições de escrita vindas de navegador precisam ter origem própria ou permitida.
  // (O ESP32 não envia Origin, então a ingestão não é afetada.)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (!origin || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    let sameHost = false;
    try {
      sameHost = new URL(origin).host === req.headers.host;
    } catch {
      /* Origin malformada */
    }
    if (sameHost || corsOrigins === '*' || corsOrigins.includes(origin)) return next();
    res.status(403).json({ error: 'Origem não permitida' });
  });

  app.get('/health', async (_req, res) => {
    const db = await pingMongo();
    res.status(db ? 200 : 503).json({ status: db ? 'ok' : 'degraded', db });
  });

  // Ingestão do ESP32: autenticada pela api_key do dispositivo, não por login.
  app.use('/api/v1/telemetry', telemetryRouter);

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/condominiums', condominiumsRouter);
  app.use('/api/v1/devices', deviceRouter);
  app.use('/api/v1/users', usersRouter);
  app.use('/api/v1/notifications', notificationsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
