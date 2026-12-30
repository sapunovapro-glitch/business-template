"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { createQuestion } from "@/lib/support";
import { supportBotToken, telegramApi } from "@/lib/telegram";
import { checkPermission } from "@/lib/session";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// Помощник в Telegram и вопросы куратору из личного кабинета (модуль автоматизации, урок 5).
// Всё — только для себя: id ученика берётся из сессии.

let supportUsername: string | null = null;

export async function createSupportLink(): Promise<ActionResult<{ url: string }>> {
  const access = await checkPermission("support.connect");
  if (!access.ok) return { ok: false, error: access.error };
  const token = supportBotToken();
  if (!token) return { ok: false, error: "Помощник в Telegram пока не подключён школой" };
  try {
    if (!supportUsername) {
      const me = await telegramApi<{ username?: string }>("getMe", {}, 10_000, token);
      supportUsername = me?.username ?? null;
    }
    if (!supportUsername) return { ok: false, error: "Telegram сейчас не отвечает. Попробуйте через минуту" };
    const code = randomBytes(18).toString("base64url");
    await db.telegramLinkCode.create({
      data: { code, purpose: "support", userId: access.user.id, expiresAt: new Date(Date.now() + 15 * 60_000) },
    });
    return { ok: true, message: "Ссылка готова", data: { url: `https://t.me/${supportUsername}?start=${code}` } };
  } catch (error) {
    return unexpectedError("learn.support_link", error);
  }
}

/** Отключить помощника: переписка с ним удаляется. */
export async function unlinkSupport(): Promise<ActionResult> {
  const access = await checkPermission("support.connect");
  if (!access.ok) return access;
  try {
    await db.botContact.deleteMany({ where: { bot: "support", userId: access.user.id } });
    await logAction({ userId: access.user.id, action: "support.unlinked", entity: "user", entityId: access.user.id });
    revalidatePath("/learn");
    return { ok: true, message: "Помощник отключён, переписка с ним удалена. Рассылки снова будут приходить на почту" };
  } catch (error) {
    return unexpectedError("learn.support_unlink", error);
  }
}

const questionSchema = z.object({ text: z.string().trim().min(3, "Напишите вопрос").max(2000, "Не длиннее 2000 символов") });

export async function askCurator(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("support.connect");
  if (!access.ok) return access;
  const parsed = questionSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  try {
    // Защита от спама: не больше 5 вопросов без ответа
    const open = await db.supportQuestion.count({ where: { userId: access.user.id, status: "open" } });
    if (open >= 5) return { ok: false, error: "У вас уже 5 вопросов ждут ответа. Дождитесь ответа куратора" };
    await createQuestion(access.user.id, parsed.data.text, "question");
    revalidatePath("/learn");
    return { ok: true, message: "Вопрос отправлен куратору. Ответ появится здесь" };
  } catch (error) {
    return unexpectedError("learn.ask_curator", error);
  }
}
