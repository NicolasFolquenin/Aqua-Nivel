#!/bin/sh
# Roda dentro do container "backup" (imagem do MongoDB, que já tem o mongodump).
#
#   sem argumentos:  fica em loop e faz um backup por dia a partir de BACKUP_HOUR_UTC
#   "agora":         faz um backup imediatamente e sai (usado por ./deploy.sh backup)
#
# Os arquivos vão para o volume aquanivel-backups (BACKUP_DIR), guardando os BACKUP_KEEP
# mais recentes.
set -u

MONGO_URI="${MONGO_URI:-mongodb://mongo:27017}"
DB="${MONGODB_DB:-caixa_dagua}"
DIR="${BACKUP_DIR:-/backups}"
HOUR="${BACKUP_HOUR_UTC:-6}"
KEEP="${BACKUP_KEEP:-14}"

log() { echo "$(date -u '+%F %T') UTC  $*"; }

backup_now() {
  mkdir -p "$DIR"
  file="$DIR/aquanivel-$(date -u +%Y%m%d-%H%M%S).archive.gz"
  # Grava num arquivo temporário e só renomeia se o dump terminar sem erro,
  # para nunca deixar um backup pela metade com cara de completo.
  if mongodump --uri="$MONGO_URI" --db="$DB" --archive="$file.part" --gzip --quiet; then
    mv "$file.part" "$file"
    log "backup ok: $(basename "$file") ($(du -h "$file" | cut -f1))"
  else
    rm -f "$file.part"
    log "ERRO: backup falhou"
    return 1
  fi

  # Mantém só os $KEEP mais recentes.
  ls -1t "$DIR"/aquanivel-*.archive.gz 2>/dev/null | tail -n +"$((KEEP + 1))" | while read -r old; do
    rm -f -- "$old"
    log "removido backup antigo: $(basename "$old")"
  done
}

if [ "${1:-}" = "agora" ]; then
  backup_now
  exit $?
fi

log "backup automático ativo: todo dia às ${HOUR}h UTC, guardando ${KEEP} arquivos em ${DIR}"
last_day=""
while true; do
  today=$(date -u +%F)
  hour=$(date -u +%H)
  # "08" → 8 (evita interpretação octal)
  hour=${hour#0}
  # Já existe backup de hoje (ex.: container reiniciado num deploy)? Não repete.
  if ls "$DIR"/aquanivel-"$(date -u +%Y%m%d)"-*.archive.gz >/dev/null 2>&1; then
    last_day="$today"
  fi
  if [ "$hour" -ge "$HOUR" ] && [ "$today" != "$last_day" ]; then
    backup_now || true
    last_day="$today"
  fi
  sleep 300
done
