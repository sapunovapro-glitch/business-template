import "server-only";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";

// Настройки входа и регистрации (библиотека Better Auth).
// Пароли хранятся в зашифрованном виде (хэш), сессии — в таблице session.

// Адреса, с которых разрешено входить. Основной — BETTER_AUTH_URL.
// В GitHub Codespaces запросы приходят через прокси, поэтому добавляем и его адреса.
const codespaceUrl = process.env.CODESPACE_NAME
  ? `https://${process.env.CODESPACE_NAME}-3000.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN ?? "app.github.dev"}`
  : undefined;
// Прокси Codespaces подменяет адрес источника запроса на localhost:3000
const trustedOrigins = codespaceUrl ? [codespaceUrl, "http://localhost:3000", "https://localhost:3000"] : [];

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  trustedOrigins,
  database: prismaAdapter(db, { provider: "postgresql" }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: true,
    // Чтобы закрыть самостоятельную регистрацию (например, для CRM только для сотрудников),
    // поставьте true — тогда пользователей добавляет владелец в разделе «Пользователи».
    disableSignUp: process.env.DISABLE_SIGN_UP === "true",
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // сессия живёт 7 дней
    updateAge: 60 * 60 * 24, // и продлевается раз в сутки при активности
  },

  user: {
    additionalFields: {
      // input: false — пользователь не может сам задать себе роль при регистрации
      role: { type: "string", defaultValue: "client", input: false },
      banned: { type: "boolean", defaultValue: false, input: false },
    },
  },

  // Защита от перебора паролей: не больше 10 попыток входа в минуту с одного адреса
  rateLimit: {
    enabled: process.env.NODE_ENV === "production",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: 5 },
    },
  },

  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          await logAction({ userId: user.id, action: "user.registered", entity: "user", entityId: user.id });
        },
      },
    },
    session: {
      create: {
        // Заблокированных пользователей не пускаем
        before: async (session) => {
          const user = await db.user.findUnique({
            where: { id: session.userId },
            select: { banned: true },
          });
          if (user?.banned) {
            throw new APIError("FORBIDDEN", { message: "Учётная запись заблокирована" });
          }
        },
        after: async (session) => {
          await logAction({
            userId: session.userId,
            action: "auth.signed_in",
            ipAddress: session.ipAddress ?? undefined,
          });
        },
      },
    },
  },

  // nextCookies должен быть последним: он сохраняет cookie при входе из server actions
  plugins: [nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;
