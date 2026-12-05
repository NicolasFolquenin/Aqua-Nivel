# Imagem do site: compila o frontend e serve com Caddy (HTTPS automático via Let's Encrypt),
# que também faz o proxy de /api para o container da API.
# Contexto de build: raiz do repositório.

# ---- build do frontend ----
FROM node:22-slim AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# Garante que nenhum .env local (ex.: modo mock) entre no build de produção.
RUN rm -f .env .env.local .env.production.local && VITE_USE_MOCK=false npm run build

# ---- servidor ----
FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
