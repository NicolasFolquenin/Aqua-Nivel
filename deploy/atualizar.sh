#!/bin/sh
# Na VPS: (re)constrói as imagens e sobe os containers. Seguro para rodar várias vezes;
# os dados (MongoDB) e os certificados HTTPS ficam em volumes e não são apagados.
#
#   sh deploy/atualizar.sh
set -eu
cd "$(dirname "$0")/.."

COMPOSE="docker compose -f docker-compose.prod.yml"

if ! docker compose version >/dev/null 2>&1; then
  echo "Docker não encontrado. Instale com:  curl -fsSL https://get.docker.com | sh"
  exit 1
fi

if [ ! -f .env ]; then
  cp deploy/.env.prod.example .env
  chmod 600 .env
  echo "Criei o arquivo .env a partir do modelo."
  echo "Preencha ao menos ADMIN_EMAIL e ADMIN_PASSWORD e rode de novo:"
  echo "  nano $(pwd)/.env"
  exit 1
fi

# .env editado no Windows vem com CRLF; o CR (\r) iria parar nos valores (ex.: no domínio).
sed -i 's/\r$//' .env

# Aviso se o primeiro admin ainda não foi configurado (só importa na primeira subida).
if ! grep -Eq '^ADMIN_EMAIL=.+' .env; then
  echo "Aviso: ADMIN_EMAIL está vazio no .env. Sem ele não será possível entrar no sistema na primeira vez."
fi

echo "Construindo e subindo os containers (a primeira vez leva alguns minutos)..."
$COMPOSE up -d --build --remove-orphans

# Remove imagens antigas que ficaram sem uso após o build.
docker image prune -f >/dev/null

$COMPOSE ps

DOMAIN=$(grep '^DOMAIN=' .env | cut -d= -f2-)
echo ""
echo "Pronto. Confira em alguns segundos:"
echo "  curl -s https://${DOMAIN:-aquanivel.norum.com.br}/health"
echo "Logs:  $COMPOSE logs -f --tail=100 web api"
