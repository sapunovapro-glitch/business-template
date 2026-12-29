import "server-only";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/payments";
import { SCHOOL_TIME_ZONE } from "@/lib/schedule";
import { firstName, reminderDue } from "@/lib/sales-text";
import { salesBotToken, telegramApi } from "@/lib/telegram";

// Напоминание об оплате в боте продаж (модуль автоматизации, урок 4).
// Если человек получил ссылку на оплату и не оплатил — через сутки бот один раз мягко напомнит.
// Только днём (10:00–21:00 по времени школы) и только тем, кто не остановил бота.
// Через сколько часов — SALES_REMINDER_HOURS в .env (по умолчанию 24). 0 — не напоминать.

const CHECK_EVERY_MS = 10 * 60_000;

function localHour(date: Date): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: SCHOOL_TIME_ZONE }).format(date));
}

/**
 * now — который сейчас час; force — «Напомнить сейчас» из раздела «Диалоги»:
 * не ждём суток и дня, но каждому напоминаем всё равно только один раз.
 */
export async function sendPaymentReminders(now = new Date(), force = false): Promise<number> {
  const hours = force ? 0 : Number(process.env.SALES_REMINDER_HOURS ?? 24);
  if (!salesBotToken() || (!force && !(hours > 0))) return 0;
  const candidates = await db.botContact.findMany({
    where: {
      bot: "sales",
      blocked: false,
      mode: "ai",
      consentAt: { not: null },
      remindedAt: null,
      paymentLinkAt: { not: null, lte: new Date(now.getTime() - hours * 3_600_000) },
    },
    include: { lead: { select: { status: true } } },
    take: 50,
  });
  let sent = 0;
  for (const contact of candidates) {
    if (!force && !reminderDue(contact, now, hours, localHour(now))) continue;
    // Отмечаем заранее: даже если Telegram не ответит, второй раз не напомним
    await db.botContact.update({ where: { id: contact.id }, data: { remindedAt: now } });
    if (contact.lead?.status === "paid") continue;
    const course = contact.paymentCourseId
      ? await db.course.findFirst({ where: { id: contact.paymentCourseId, published: true }, select: { id: true, title: true } })
      : null;
    if (!course) continue;
    const name = firstName(contact.name);
    const text =
      `${name ? `${name}, з` : "З"}дравствуйте! Вы смотрели курс «${course.title}». Место ещё ждёт вас — оплатить можно на странице курса.\n\n` +
      "Остались вопросы? Просто напишите — отвечу.";
    const ok = await telegramApi(
      "sendMessage",
      { chat_id: contact.chatId, text, reply_markup: { inline_keyboard: [[{ text: `Оплатить «${course.title}»`, url: siteUrl(`/catalog/${course.id}`) }]] } },
      10_000,
      salesBotToken(),
    );
    if (ok) {
      await db.botMessage.create({ data: { contactId: contact.id, role: "bot", text } });
      sent++;
    }
  }
  return sent;
}

const globalForReminders = globalThis as unknown as { salesRemindersStarted?: boolean };

export function startSalesReminders(): void {
  if (globalForReminders.salesRemindersStarted) return;
  globalForReminders.salesRemindersStarted = true;
  setInterval(() => {
    sendPaymentReminders().catch((error) => console.error("[бот продаж] напоминания:", error instanceof Error ? error.message : error));
  }, CHECK_EVERY_MS);
}
