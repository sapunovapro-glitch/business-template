#!/usr/bin/env bash
# Восстановление из резервной копии.
#   ./scripts/restore.sh 2026-11-30_03-00
# ВНИМАНИЕ: текущие данные в базе и файлы будут ЗАМЕНЕНЫ данными из копии.
# Сначала потренируйтесь на тестовой версии сервиса.
set -euo pipefail

cd "$(dirname "$0")/.."
set -a; source .env; set +a
# Можно указать другой адрес базы для копирования (например, при проверке в GitHub Actions)
DB_URL="${BACKUP_DATABASE_URL:-$DATABASE_URL}"

STAMP="${1:-}"
DIR="backups"
if [[ -z "$STAMP" || ! -f "$DIR/db_$STAMP.dump" ]]; then
  echo "Укажите дату копии. Доступные копии:"
  ls "$DIR" | sed -n 's/^db_\(.*\)\.dump$/  \1/p'
  exit 1
fi

read -r -p "Заменить текущие данные копией от $STAMP? Напишите ДА: " answer
[[ "$answer" == "ДА" ]] || { echo "Отменено."; exit 1; }

echo "→ Останавливаю приложение…"
docker compose stop app

echo "→ Восстанавливаю базу данных…"
docker run --rm -i --network host "${PG_CLIENT_IMAGE:-postgres:alpine}" \
  pg_restore --clean --if-exists --no-owner --no-privileges --dbname "$DB_URL" < "$DIR/db_$STAMP.dump"

if [[ -f "$DIR/uploads_$STAMP.tar.gz" ]]; then
  echo "→ Восстанавливаю файлы…"
  docker run --rm -v "${COMPOSE_PROJECT_NAME:-business}_uploads:/uploads" -v "$PWD/$DIR:/backup:ro" alpine \
    sh -c "rm -rf /uploads/* && tar xzf /backup/uploads_$STAMP.tar.gz -C /uploads"
fi

echo "→ Запускаю приложение…"
docker compose start app
echo "✓ Восстановлено из копии $STAMP. Откройте сайт и проверьте данные."
