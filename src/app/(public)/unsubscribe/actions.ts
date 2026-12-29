"use server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { readUnsubscribeToken } from "@/lib/unsubscribe";
import { unexpectedError, type ActionResult } from "@/lib/action-result";

// Отписка от рассылок (модуль автоматизации, урок 2). Вход не нужен: адрес берём из подписанной ссылки в письме.

const schema = z.object({ token: z.string().min(10).max(800) });

export async function unsubscribe(input: unknown): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Ссылка повреждена" };
  const email = readUnsubscribeToken(parsed.data.token);
  if (!email) return { ok: false, error: "Ссылка повреждена" };
  try {
    await db.emailUnsubscribe.upsert({ where: { email }, create: { email }, update: {} });
    // Адрес в журнал не пишем — только сам факт отписки
    await logAction({ action: "mailing.unsubscribed", entity: "email" });
    return { ok: true, message: "Готово — рассылки на этот адрес больше не придут." };
  } catch (error) {
    return unexpectedError("mailing.unsubscribe", error);
  }
}
