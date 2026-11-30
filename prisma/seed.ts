// Начальные данные: создаёт владельца (роль admin) из переменных окружения.
// Запуск: npm run db:seed
// Безопасно запускать повторно — если пользователь уже есть, ему просто выдаётся роль владельца.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME?.trim() || "Владелец";

  if (!email || !password) {
    throw new Error("Задайте ADMIN_EMAIL и ADMIN_PASSWORD в файле .env");
  }
  if (password.length < 8) {
    throw new Error("ADMIN_PASSWORD должен быть не короче 8 символов");
  }

  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    await db.user.update({ where: { id: existing.id }, data: { role: "admin", banned: false } });
    console.log(`Пользователь ${email} уже есть — назначен владельцем.`);
    return;
  }

  const userId = randomUUID();
  await db.$transaction([
    db.user.create({ data: { id: userId, email, name, role: "admin", emailVerified: true } }),
    db.account.create({
      data: {
        id: randomUUID(),
        userId,
        accountId: userId,
        providerId: "credential",
        password: await hashPassword(password),
      },
    }),
    db.auditLog.create({ data: { userId, action: "user.created", entity: "user", entityId: userId, details: { email, role: "admin", by: "seed" } } }),
  ]);
  console.log(`Создан владелец ${email}. Войдите с паролем из ADMIN_PASSWORD и смените его в личном кабинете.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
