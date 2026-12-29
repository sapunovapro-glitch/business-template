"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { checkPermission, getCurrentUser, getRequestIp } from "@/lib/session";
import { botToken, botUsername } from "@/lib/telegram";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

const profileSchema = z.object({
  name: z.string().trim().min(1, "Укажите имя").max(100, "Слишком длинное имя"),
});

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Введите текущий пароль"),
    newPassword: z.string().min(8, "Пароль не короче 8 символов").max(128),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, { message: "Пароли не совпадают", path: ["confirm"] });

export async function updateProfile(input: unknown): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Нужно войти в систему" };

  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  try {
    // Меняем только свои данные: id берём из сессии, а не из формы
    await db.user.update({ where: { id: user.id }, data: { name: parsed.data.name } });
    await logAction({ userId: user.id, action: "profile.updated", entity: "user", entityId: user.id });
    revalidatePath("/", "layout");
    return { ok: true, message: "Профиль сохранён" };
  } catch (error) {
    return unexpectedError("profile.update", error);
  }
}

export async function changePassword(input: unknown): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Нужно войти в систему" };

  const parsed = passwordSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  try {
    await auth.api.changePassword({
      headers: await headers(),
      body: {
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
        revokeOtherSessions: true, // выходим на всех остальных устройствах
      },
    });
  } catch {
    return { ok: false, error: "Текущий пароль указан неверно", fieldErrors: { currentPassword: "Неверный пароль" } };
  }

  await logAction({
    userId: user.id,
    action: "profile.password_changed",
    entity: "user",
    entityId: user.id,
    ipAddress: await getRequestIp(),
  });
  return { ok: true, message: "Пароль изменён" };
}

// ─── Telegram (модуль автоматизации, урок 2) ────────────────────────────

/** Одноразовая ссылка на бота школы: открыл в Telegram, нажал «Запустить» — и Telegram подключён. */
export async function createTelegramLink(): Promise<ActionResult<{ url: string }>> {
  const access = await checkPermission("telegram.connect");
  if (!access.ok) return { ok: false, error: access.error };
  const user = access.user;
  if (!botToken()) return { ok: false, error: "Бот школы ещё не подключён: нет TELEGRAM_BOT_TOKEN в настройках" };

  try {
    const username = await botUsername();
    if (!username) return { ok: false, error: "Telegram не узнал бота. Проверьте токен в TELEGRAM_BOT_TOKEN" };
    const code = randomBytes(18).toString("base64url");
    await db.telegramLinkCode.create({ data: { code, userId: user.id, expiresAt: new Date(Date.now() + 15 * 60_000) } });
    return { ok: true, message: "Ссылка готова", data: { url: `https://t.me/${username}?start=${code}` } };
  } catch (error) {
    return unexpectedError("profile.telegram_link", error);
  }
}

export async function unlinkTelegram(): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Нужно войти в систему" };
  try {
    await db.user.update({ where: { id: user.id }, data: { telegramChatId: null, telegramLinkedAt: null } });
    await logAction({ userId: user.id, action: "telegram.unlinked", entity: "user", entityId: user.id });
    revalidatePath("/profile");
    return { ok: true, message: "Telegram отключён — уведомления больше не придут" };
  } catch (error) {
    return unexpectedError("profile.telegram_unlink", error);
  }
}
