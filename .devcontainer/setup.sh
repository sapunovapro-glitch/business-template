#!/usr/bin/env bash
# Первичная настройка облачной среды: настройки, пакеты, таблицы базы, владелец.
set -euo pipefail

if [ ! -f .env ]; then
  cp .env.example .env
  # Случайный секрет для сессий
  secret="$(openssl rand -base64 32 | tr -d '\n')"
  sed -i "s|^BETTER_AUTH_SECRET=.*|BETTER_AUTH_SECRET=\"$secret\"|" .env
  # В Codespaces сайт открывается по особому адресу — вход должен его знать
  if [ -n "${CODESPACE_NAME:-}" ]; then
    url="https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
    sed -i "s|^BETTER_AUTH_URL=.*|BETTER_AUTH_URL=\"$url\"|" .env
  fi
  sed -i 's|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD="admin12345"|' .env
  # Облачная среда — для проверки, поэтому в ней есть тестовые данные
  echo 'DEMO_DATA="true"' >> .env
fi

npm ci
# База запускается вместе со средой — ждём, пока она будет готова
for i in $(seq 1 30); do
  (echo > /dev/tcp/127.0.0.1/5432) 2>/dev/null && break
  sleep 2
done
npx prisma migrate deploy
npm run db:seed
npm run db:demo

echo
echo "Готово. Вход: admin@example.com / admin12345. Тестовые пользователи — пароль test12345"
