# Сборка приложения в Docker-образ для сервера (Timeweb Cloud или любой другой VPS).
# Собирается командой: docker compose build

# ─── 1. Зависимости ─────────────────────────────────────────────────────
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
# DATABASE_URL нужен только чтобы prisma generate прочитал настройки — к базе он не подключается
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"
RUN npm ci

# ─── 2. Сборка ──────────────────────────────────────────────────────────
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"
RUN npx prisma generate && npm run build

# ─── 3. Миграции базы (отдельный короткоживущий контейнер) ──────────────
FROM node:22-alpine AS migrator
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json prisma.config.ts ./
COPY prisma ./prisma
COPY --from=builder /app/src/generated ./src/generated
CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]

# ─── 4. Готовое приложение ──────────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV UPLOAD_DIR=/app/uploads

RUN addgroup -S app && adduser -S app -G app \
  && mkdir -p /app/uploads && chown app:app /app/uploads

COPY --from=builder --chown=app:app /app/.next/standalone ./
COPY --from=builder --chown=app:app /app/.next/static ./.next/static
COPY --from=builder --chown=app:app /app/public ./public

USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
