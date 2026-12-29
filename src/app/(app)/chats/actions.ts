"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { can } from "@/lib/roles";
import { sendPaymentReminders } from "@/lib/sales-reminders";
import { checkPermission } from "@/lib/session";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// Кто отвечает клиенту в боте продаж: ИИ или эксперт (модуль автоматизации, урок 4)

const schema = z.object({ id: z.string().min(1).max(50), mode: z.enum(["ai", "expert"]) });

export async function setChatMode(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("chats.view");
  if (!access.ok) return access;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  try {
    const { user } = access;
    const updated = await db.botContact.updateMany({
      where: { id: parsed.data.id, ...(can(user.role, "leads.view_all") ? {} : { lead: { assigneeId: user.id } }) },
      data: { mode: parsed.data.mode },
    });
    if (updated.count === 0) return { ok: false, error: "Переписка не найдена" };
    await logAction({ userId: user.id, action: "bot.mode_changed", entity: "bot_contact", entityId: parsed.data.id, details: { to: parsed.data.mode === "ai" ? "ИИ" : "эксперт" } });
    revalidatePath("/chats");
    return { ok: true, message: parsed.data.mode === "ai" ? "Теперь отвечает ИИ" : "ИИ замолчал — отвечаете вы через бот школы" };
  } catch (error) {
    return unexpectedError("chats.mode", error);
  }
}

/** Урок 4: напомнить об оплате сейчас, не дожидаясь суток. Только эксперт; каждому — один раз. */
export async function remindNow(): Promise<ActionResult> {
  const access = await checkPermission("chats.view");
  if (!access.ok) return access;
  if (!can(access.user.role, "leads.view_all")) return { ok: false, error: "Напоминания отправляет эксперт" };
  try {
    const sent = await sendPaymentReminders(new Date(), true);
    await logAction({ userId: access.user.id, action: "bot.reminders_sent", entity: "bot_contact", details: { sent } });
    revalidatePath("/chats");
    return { ok: true, message: sent ? `Напоминаний отправлено: ${sent}` : "Напоминать некому: все, кто получил ссылку, уже оплатили или получили напоминание" };
  } catch (error) {
    return unexpectedError("chats.remind", error);
  }
}
