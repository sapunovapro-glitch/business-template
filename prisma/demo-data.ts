// Тестовые данные для проверки сервиса в облаке GitHub: придуманные ученики, курсы и т.п.
// Запуск: npm run db:demo
// Работает, только если в .env стоит DEMO_DATA="true" (так настроено в облачной среде).
// На рабочем сервере тестовые данные не создаются.
// Безопасно запускать повторно: уже существующие записи не дублируются.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

// Пароль всех тестовых пользователей
const DEMO_PASSWORD = "test12345";

const DEMO_USERS = [
  { email: "anna@example.com", name: "Анна Смирнова", role: "client" },
  { email: "oleg@example.com", name: "Олег Петров", role: "client" },
  { email: "maria@example.com", name: "Мария Куратор", role: "manager" },
];

async function upsertUser(user: { email: string; name: string; role: string }) {
  const existing = await db.user.findUnique({ where: { email: user.email }, select: { id: true } });
  if (existing) return existing.id;
  const id = randomUUID();
  await db.$transaction([
    db.user.create({ data: { id, email: user.email, name: user.name, role: user.role, emailVerified: true } }),
    db.account.create({
      data: { id: randomUUID(), userId: id, accountId: id, providerId: "credential", password: await hashPassword(DEMO_PASSWORD) },
    }),
  ]);
  return id;
}

async function main() {
  if (process.env.DEMO_DATA !== "true") {
    console.log("Тестовые данные не созданы: в .env нет DEMO_DATA=\"true\".");
    return;
  }

  for (const user of DEMO_USERS) await upsertUser(user);

  // Тестовые данные новых разделов добавляйте ниже — так, чтобы повторный запуск не создавал дублей.

  console.log(`Тестовые данные готовы. Пароль тестовых пользователей: ${DEMO_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
