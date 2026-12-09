import { env } from './config/env.js';
import { connectMongo, disconnectMongo } from './db/mongo.js';
import { createApp } from './app.js';
import { initPush } from './lib/push.js';
import { startAlertLoop, stopAlertLoop } from './modules/alerts/alerts.service.js';
import { bootstrapAdmin } from './modules/users/users.routes.js';

async function main() {
  await connectMongo();
  await bootstrapAdmin();
  await initPush();
  startAlertLoop();

  const server = createApp().listen(env.PORT, () => {
    console.log(`[api] ouvindo em http://localhost:${env.PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[api] ${signal} recebido, encerrando...`);
    stopAlertLoop();
    server.close(async () => {
      await disconnectMongo();
      process.exit(0);
    });
    // Força a saída se alguma conexão ficar presa.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[api] falha ao iniciar:', err);
  process.exit(1);
});
