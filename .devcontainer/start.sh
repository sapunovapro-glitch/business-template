#!/usr/bin/env bash
# Запускается при каждом старте облачной среды.
# 1) Запускает сайт.
# 2) Делает адрес сайта открытым (нужно, чтобы банк мог прислать уведомление об оплате).
# 3) Каждые 20 секунд забирает изменения, которые Claude сохранил на GitHub,
#    и сам применяет их: новые пакеты, изменения базы, тестовые данные.
#    Ученику достаточно обновить страницу сайта.
# Журнал: /tmp/auto-update.log, журнал сайта: /tmp/next-dev.log

cd "$(dirname "$0")/.." || exit 1

# Скрипт запускается при старте среды и каждый раз, когда открывается редактор.
# Работает всегда только одна копия: если она уже запущена — выходим.
PIDFILE=/tmp/auto-update.pid
if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
  exit 0
fi
# Облачная среда закрывает сессию, из которой запустила скрипт.
# Поэтому скрипт перезапускает сам себя отдельным фоновым процессом, который продолжит работать.
if [ "${1:-}" != "--foreground" ]; then
  setsid nohup bash "$0" --foreground >> /tmp/auto-update.log 2>&1 < /dev/null &
  exit 0
fi
echo $$ > "$PIDFILE"
BRANCH="${AUTO_UPDATE_BRANCH:-main}"

start_site() {
  pkill -f "next dev" 2>/dev/null
  sleep 1
  nohup npm run dev > /tmp/next-dev.log 2>&1 &
}

log() { echo "$(date +%H:%M:%S) $*"; }

start_site

# Открытый адрес нужен, чтобы банк мог прислать уведомление об оплате.
# Если не получится — сайт всё равно открывается у владельца среды (вкладка Ports).
make_public() {
  [ -n "${CODESPACE_NAME:-}" ] && command -v gh > /dev/null || return 0
  gh codespace ports visibility 3000:public -c "$CODESPACE_NAME" > /dev/null 2>&1
}

# Ждём, пока сайт запустится, и только потом открываем адрес:
# до этого облако ещё не знает про порт 3000 и может сбросить настройку.
for _ in $(seq 1 60); do
  curl -s -o /dev/null --max-time 5 http://localhost:3000/api/health && break
  sleep 5
done
make_public && log "Адрес сайта открыт" || log "Не удалось открыть адрес сайта автоматически"

tick=0
while true; do
  sleep 20
  # Раз в 5 минут повторяем: после перезапуска среды облако может снова закрыть адрес
  tick=$((tick + 1))
  if [ $((tick % 15)) -eq 0 ]; then make_public; fi
  git fetch -q origin "$BRANCH" 2>/dev/null || continue
  [ "$(git rev-parse HEAD)" = "$(git rev-parse "origin/$BRANCH")" ] && continue

  changed="$(git diff --name-only HEAD "origin/$BRANCH")"
  if ! git merge --ff-only -q "origin/$BRANCH" 2>/dev/null; then
    log "Есть изменения, сделанные прямо в облачной среде, — автообновление пропущено"
    continue
  fi
  log "Получены изменения с GitHub"

  restart=false
  if grep -q '^package-lock.json$' <<< "$changed"; then
    log "Устанавливаю новые пакеты"
    npm ci > /tmp/npm-ci.log 2>&1 || log "Ошибка установки пакетов, см. /tmp/npm-ci.log"
    restart=true
  fi
  if grep -q '^prisma/' <<< "$changed"; then
    log "Обновляю базу данных"
    npx prisma generate > /dev/null 2>&1
    npx prisma migrate deploy || log "Ошибка обновления базы"
    restart=true
  fi
  if grep -q '^prisma/demo-data' <<< "$changed"; then
    log "Добавляю тестовые данные"
    npm run db:demo || log "Ошибка тестовых данных"
  fi
  if [ "$restart" = true ]; then
    log "Перезапускаю сайт"
    start_site
  fi
done
