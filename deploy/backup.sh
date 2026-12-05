#!/bin/sh
# Backup do banco (MongoDB) da VPS, compactado, mantendo os 14 mais recentes.
#
#   sh deploy/backup.sh
#
# Backup diário às 3h (rode "crontab -e" na VPS e acrescente a linha abaixo):
#   0 3 * * * sh $HOME/aquanivel/deploy/backup.sh >> $HOME/aquanivel-backups/backup.log 2>&1
#
# Restaurar um backup (substitui os dados atuais!):
#   docker compose -f docker-compose.prod.yml exec -T mongo \
#     mongorestore --archive --gzip --drop < ~/aquanivel-backups/ARQUIVO.archive.gz
set -eu
cd "$(dirname "$0")/.."

DEST="${BACKUP_DIR:-$HOME/aquanivel-backups}"
KEEP="${BACKUP_KEEP:-14}"
mkdir -p "$DEST"

FILE="$DEST/aquanivel-$(date +%Y%m%d-%H%M).archive.gz"
TMP="$FILE.part"

docker compose -f docker-compose.prod.yml exec -T mongo \
  mongodump --archive --gzip --db caixa_dagua > "$TMP"
mv "$TMP" "$FILE"

# Apaga os mais antigos, mantendo os $KEEP mais recentes.
ls -1t "$DEST"/aquanivel-*.archive.gz 2>/dev/null | tail -n +"$((KEEP + 1))" | while read -r old; do
  rm -f -- "$old"
done

echo "$(date '+%F %T') backup ok: $FILE ($(du -h "$FILE" | cut -f1))"
echo "Copie os backups para fora da VPS de vez em quando (ex.: scp para o seu computador)."
