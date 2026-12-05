import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  // Em desenvolvimento, /api é repassado para o backend local. Em produção,
  // o proxy reverso (Caddy/Nginx) faz o mesmo papel em aquanivel.norum.com.br.
  const apiTarget = env.API_PROXY_TARGET || 'http://localhost:3333';

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': apiTarget,
        '/health': apiTarget,
      },
    },
  };
});
