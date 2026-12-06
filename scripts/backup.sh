#!/usr/bin/env bash
# Резервная копия: база данных + загруженные файлы.
# Запуск на сервере из папки проекта:  ./scripts/backup.sh
# Копии складываются в папку backups/, старше 14 дней удаляются.
# Автоматический запуск каждую ночь — см. DEPLOY.md (раздел «Резервные копии»).
set -euo pipefail

cd "$(dirname "$0")/.."
set -a; source .env; set +a
# Можно указать другой адрес базы для копирования (например, при проверке в GitHub Actions)
DB_URL="${BACKUP_DATABASE_URL:-$DATABASE_URL}"

KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H-%M)"
DIR="backups"
mkdir -p "$DIR"

echo "→ Копирую базу данных…"
docker run --rm --network host "${PG_CLIENT_IMAGE:-postgres:alpine}" \
  pg_dump --format=custom --no-owner --no-privileges "$DB_URL" > "$DIR/db_$STAMP.dump"

echo "→ Копирую загруженные файлы…"
docker run --rm -v "${COMPOSE_PROJECT_NAME:-business}_uploads:/uploads:ro" -v "$PWD/$DIR:/backup" alpine \
  tar czf "/backup/uploads_$STAMP.tar.gz" -C /uploads .

echo "→ Удаляю копии старше $KEEP_DAYS дней…"
find "$DIR" -type f \( -name 'db_*.dump' -o -name 'uploads_*.tar.gz' \) -mtime +"$KEEP_DAYS" -delete

echo "✓ Готово: $DIR/db_$STAMP.dump и $DIR/uploads_$STAMP.tar.gz"
