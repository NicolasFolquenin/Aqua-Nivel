#!/bin/sh
# Deploy do AquaNível numa VPS Ubuntu/Debian, com Docker.
#
# Primeira vez (instala git e Docker se faltarem, baixa o código e sobe tudo):
#   curl -fsSL https://raw.githubusercontent.com/NicolasFolquenin/Aqua-Nivel/main/deploy.sh | sh
#
# Atualizar para a última versão do GitHub:
#   ~/aquanivel/deploy.sh
#
# Outros comandos:
#   ~/aquanivel/deploy.sh status           containers e saúde
#   ~/aquanivel/deploy.sh logs             acompanhar os logs (Ctrl+C para sair)
#   ~/aquanivel/deploy.sh backup           fazer um backup do banco agora
#   ~/aquanivel/deploy.sh backups          listar os backups guardados
#   ~/aquanivel/deploy.sh copiar-backups   copiar os backups para ~/aquanivel-backups (para baixar via scp)
#
# Variáveis opcionais: AQUANIVEL_DIR (padrão ~/aquanivel), AQUANIVEL_BRANCH (padrão main),
# DOMAIN e ADMIN_EMAIL (preenchem o .env na primeira vez sem perguntar).
#
# Os dados ficam em volumes do Docker (veja docker-compose.prod.yml) e nunca são apagados
# por este script.

set -eu

REPO_URL="https://github.com/NicolasFolquenin/Aqua-Nivel.git"

# Pasta do projeto: AQUANIVEL_DIR, ou a pasta deste script quando ele roda de dentro de uma
# instalação (ex.: /opt/servicos/aqua-nivel/deploy.sh), ou ~/aquanivel na primeira instalação.
SCRIPT_DIR=""
case "$0" in
  */deploy.sh | deploy.sh) SCRIPT_DIR=$(cd "$(dirname "$0")" 2>/dev/null && pwd) || SCRIPT_DIR="" ;;
esac
if [ -n "${AQUANIVEL_DIR:-}" ]; then
  DIR="$AQUANIVEL_DIR"
elif [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/docker-compose.prod.yml" ]; then
  DIR="$SCRIPT_DIR"
else
  DIR="$HOME/aquanivel"
fi
BRANCH="${AQUANIVEL_BRANCH:-main}"
DEFAULT_DOMAIN="aquanivel.norum.com.br"

say()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!! \033[0m %s\n' "$*"; }
die()  { printf '\033[1;31mErro:\033[0m %s\n' "$*" >&2; exit 1; }

SUDO=""
if [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1; then SUDO="sudo"; fi
DOCKER="docker"

has_tty() { (exec </dev/tty) 2>/dev/null; }

# ask "pergunta" "padrão": lê do terminal (funciona também com "curl ... | sh").
ask() {
  answer=""
  if has_tty; then
    if [ -n "$2" ]; then printf '%s [%s]: ' "$1" "$2" >/dev/tty; else printf '%s: ' "$1" >/dev/tty; fi
    read -r answer </dev/tty || answer=""
  fi
  printf '%s' "${answer:-$2}"
}

ensure_tools() {
  if ! command -v git >/dev/null 2>&1; then
    say "Instalando git..."
    $SUDO apt-get update -qq && $SUDO apt-get install -y -qq git
  fi
  if ! command -v docker >/dev/null 2>&1; then
    say "Instalando Docker..."
    curl -fsSL https://get.docker.com | $SUDO sh
  fi
  # Usuário fora do grupo "docker"? Usa sudo para falar com o Docker.
  if docker info >/dev/null 2>&1; then DOCKER="docker"; else DOCKER="$SUDO docker"; fi
  $DOCKER compose version >/dev/null 2>&1 ||
    die "Docker Compose não encontrado. Reinstale o Docker: curl -fsSL https://get.docker.com | sh"
}

env_get() { [ -f "$DIR/.env" ] && grep "^$1=" "$DIR/.env" | tail -n 1 | cut -d= -f2- || true; }

# Combina o compose principal com o do modo de proxy ("proprio" ou "externo"), lido do .env.
compose() {
  mode=$(env_get MODO_PROXY)
  case "$mode" in externo) ;; *) mode=proprio ;; esac
  $DOCKER compose -f "$DIR/docker-compose.prod.yml" -f "$DIR/deploy/compose.$mode.yml" \
    --project-directory "$DIR" "$@"
}

port_in_use() { ss -tlnH "( sport = :$1 )" 2>/dev/null | grep -q .; }

# IP do Docker no host (docker0): alcançável pelos containers do proxy, não pela internet.
docker_host_ip() {
  ip -4 -o addr show docker0 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | grep . || echo 172.17.0.1
}

update_code() {
  if [ -d "$DIR/.git" ]; then
    say "Atualizando o código (branch $BRANCH)..."
    git -C "$DIR" fetch --quiet origin "$BRANCH"
    git -C "$DIR" checkout --quiet "$BRANCH"
    git -C "$DIR" merge --ff-only --quiet "origin/$BRANCH" ||
      die "Há alterações locais em $DIR que impedem a atualização. Veja: git -C $DIR status"
  elif [ -d "$DIR" ] && [ -n "$(ls -A "$DIR" 2>/dev/null)" ]; then
    die "$DIR já existe e não é um clone do repositório. Mova ou apague a pasta e rode de novo."
  else
    say "Baixando o código em $DIR..."
    git clone --quiet --branch "$BRANCH" "$REPO_URL" "$DIR"
  fi
  chmod +x "$DIR/deploy.sh" 2>/dev/null || true
}

set_env() {
  # Escapa os caracteres especiais do sed no valor.
  value=$(printf '%s' "$2" | sed 's/[&|\\]/\\&/g')
  sed -i "s|^$1=.*|$1=$value|" "$DIR/.env"
}

FIRST_PASSWORD=""

setup_env() {
  if [ -f "$DIR/.env" ]; then
    # .env editado no Windows vem com CRLF; o CR iria parar nos valores (ex.: no domínio).
    sed -i 's/\r$//' "$DIR/.env"
    return
  fi

  say "Primeira instalação: configurando $DIR/.env"

  domain="${DOMAIN:-}"
  [ -n "$domain" ] || domain=$(ask "Domínio do site" "$DEFAULT_DOMAIN")

  email="${ADMIN_EMAIL:-}"
  while ! printf '%s' "$email" | grep -Eq '^[^@ ]+@[^@ ]+\.[^@ ]+$'; do
    has_tty || die "Informe o e-mail do administrador: ADMIN_EMAIL=voce@exemplo.com sh deploy.sh"
    [ -z "$email" ] || warn "E-mail inválido: $email"
    email=$(ask "E-mail do administrador (seu login)" "")
  done

  # Portas 80/443 já ocupadas (outro proxy, ex.: Nginx Proxy Manager)? Fica atrás dele.
  mode="${MODO_PROXY:-}"
  if [ -z "$mode" ]; then
    if port_in_use 80 || port_in_use 443; then mode=externo; else mode=proprio; fi
  fi
  bind="${WEB_BIND:-}"
  if [ "$mode" = "externo" ] && [ -z "$bind" ]; then
    port=8096
    while port_in_use "$port"; do port=$((port + 1)); done
    bind="$(docker_host_ip):$port"
  fi
  say "Modo de proxy: $mode${bind:+ (o site escuta em $bind)}"

  # Senha inicial aleatória; mostrada no fim. Troque em "Alterar senha" depois de entrar.
  FIRST_PASSWORD=$(tr -dc 'A-Za-z0-9' </dev/urandom | head -c 16)

  # Só cria o .env com tudo em mãos: um .env incompleto faria a próxima execução
  # pular esta etapa e o sistema ficaria sem administrador.
  umask 077
  cp "$DIR/deploy/.env.prod.example" "$DIR/.env"
  chmod 600 "$DIR/.env"
  set_env DOMAIN "$domain"
  set_env ADMIN_EMAIL "$email"
  set_env ADMIN_PASSWORD "$FIRST_PASSWORD"
  set_env MODO_PROXY "$mode"
  [ -z "$bind" ] || set_env WEB_BIND "$bind"
}

wait_api() {
  i=0
  status=""
  while [ "$i" -lt 60 ]; do
    id=$(compose ps -q api 2>/dev/null || true)
    if [ -n "$id" ]; then
      status=$($DOCKER inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$id" 2>/dev/null || true)
    fi
    [ "$status" = "healthy" ] && return 0
    i=$((i + 1))
    sleep 3
  done
  return 1
}

deploy_up() {
  say "Construindo e subindo os containers (a primeira vez leva alguns minutos)..."
  compose up -d --build --remove-orphans
  $DOCKER image prune -f >/dev/null 2>&1 || true

  say "Aguardando a API ficar pronta..."
  api_ok=1
  wait_api || api_ok=0
  compose ps

  domain=$(grep '^DOMAIN=' "$DIR/.env" | cut -d= -f2-)
  echo ""
  if [ "$api_ok" -eq 1 ]; then
    say "AquaNível no ar: https://${domain:-$DEFAULT_DOMAIN}"
  else
    warn "A API ainda não respondeu. Veja os logs: $DIR/deploy.sh logs"
  fi
  if [ "$(env_get MODO_PROXY)" = "externo" ]; then
    bind=$(env_get WEB_BIND)
    bind_host=${bind%:*}
    bind_port=${bind##*:}
    if curl -fsS -m 5 "http://$bind/health" >/dev/null 2>&1; then
      say "Site respondendo em http://$bind (interno)."
    else
      warn "Nada respondendo em http://$bind ainda."
    fi
    cat <<EOF
    Falta ligar o domínio no proxy da VPS (ex.: Nginx Proxy Manager → Proxy Hosts → Add):
      Domain Names:          ${domain:-$DEFAULT_DOMAIN}
      Scheme / Forward Host: http / $bind_host
      Forward Port:          $bind_port
      Aba SSL:               Request a new SSL Certificate + Force SSL
EOF
  else
    echo "    O HTTPS só funciona depois que o DNS de ${domain:-$DEFAULT_DOMAIN} aponta para esta VPS"
    echo "    e as portas 80 e 443 estão liberadas."
  fi

  if [ -n "$FIRST_PASSWORD" ]; then
    email=$(grep '^ADMIN_EMAIL=' "$DIR/.env" | cut -d= -f2-)
    cat <<EOF

  ┌──────────────── Login do administrador ────────────────┐
     Site:   https://${domain:-$DEFAULT_DOMAIN}
     E-mail: $email
     Senha:  $FIRST_PASSWORD
  └────────────────────────────────────────────────────────┘
  Anote agora. Depois de entrar, troque a senha em "Alterar senha".
  (Ela também fica em $DIR/.env até você apagar a linha ADMIN_PASSWORD.)

EOF
  fi
}

usage() {
  echo "Uso: deploy.sh [deploy|status|logs|backup|backups|copiar-backups]"
}

main() {
  cmd="${1:-deploy}"
  case "$cmd" in
    deploy | --ja-atualizado) ;;
    status)
      ensure_tools
      compose ps
      exit 0 ;;
    logs)
      ensure_tools
      compose logs -f --tail=100 web api backup
      exit 0 ;;
    backup)
      ensure_tools
      compose exec -T backup sh /scripts/backup-loop.sh agora
      exit 0 ;;
    backups)
      ensure_tools
      compose exec -T backup sh -c 'ls -lh /backups'
      exit 0 ;;
    copiar-backups)
      ensure_tools
      mkdir -p "$HOME/aquanivel-backups"
      compose cp backup:/backups/. "$HOME/aquanivel-backups/"
      say "Backups copiados para $HOME/aquanivel-backups (baixe com scp)."
      exit 0 ;;
    -h | --help | help)
      usage
      exit 0 ;;
    *)
      usage
      die "Comando desconhecido: $cmd" ;;
  esac

  ensure_tools

  if [ "$cmd" != "--ja-atualizado" ]; then
    update_code
    # Continua com a versão recém-baixada deste script (ele pode ter mudado no GitHub).
    exec sh "$DIR/deploy.sh" --ja-atualizado
  fi

  setup_env
  deploy_up
}

main "$@"
