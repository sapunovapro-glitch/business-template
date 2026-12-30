import "server-only";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { APP_NAME } from "@/lib/config";
import { mailMode, sendMail } from "@/lib/mail";
import { siteUrl } from "@/lib/payments";
import { dateKey, nextDateKey, zonedToUtc } from "@/lib/schedule";
import { unsubscribeToken } from "@/lib/unsubscribe";
import { salesBotToken, supportBotToken, telegramApi } from "@/lib/telegram";
import {
  MAILING_GROUPS,
  composeMailingLetter,
  composeTelegramMailing,
  uniqueRecipients,
  type MailingGroupKey,
  type Recipient,
} from "@/lib/mailing-text";

// Рассылки (модуль автоматизации, урок 2): кому отправить и сама отправка.
// Группы — готовые условия на сервере. Эксперт выбирает группу кнопкой в боте,
// поэтому в запрос к базе никогда не попадает то, что человек ввёл руками.

export type GroupChoice = { key: MailingGroupKey; courseId?: string | null };

const UNPAID_LEAD_STATUSES = ["new", "consultation", "awaiting_payment"];

async function rawRecipients(choice: GroupChoice): Promise<Recipient[]> {
  switch (choice.key) {
    case "all_students":
      return db.user.findMany({ where: { role: "client", banned: false }, select: { email: true, name: true } });
    case "course_students": {
      if (!choice.courseId) return [];
      const orders = await db.order.findMany({
        where: { courseId: choice.courseId, status: "paid", user: { banned: false } },
        select: { user: { select: { email: true, name: true } } },
      });
      return orders.map((o) => o.user);
    }
    case "leads_unpaid":
      return db.lead.findMany({
        where: { status: { in: UNPAID_LEAD_STATUSES }, email: { not: "" } },
        select: { email: true, name: true },
      });
    case "bookings_tomorrow": {
      const tomorrow = nextDateKey(dateKey(new Date()));
      const from = zonedToUtc(tomorrow, 0);
      const to = zonedToUtc(nextDateKey(tomorrow), 0);
      const bookings = await db.booking.findMany({
        where: { status: "active", startsAt: { gte: from, lt: to }, user: { banned: false } },
        select: { user: { select: { email: true, name: true } } },
      });
      return bookings.map((b) => b.user);
    }
    case "telegram_subscribers":
      return [];
  }
}

/** Урок 4: подписчики бота продаж — только те, кто сам согласился на новости и не остановил бота. */
async function telegramSubscribers(): Promise<Recipient[]> {
  const contacts = await db.botContact.findMany({
    where: { bot: "sales", blocked: false, consentAt: { not: null }, mailingConsentAt: { not: null } },
    select: { chatId: true, name: true },
  });
  return contacts.map((c) => ({ email: "", name: c.name, chatId: c.chatId }));
}

export async function recipientsFor(choice: GroupChoice): Promise<Recipient[]> {
  if (choice.key === "telegram_subscribers") return telegramSubscribers();
  const [list, unsubscribed] = await Promise.all([
    rawRecipients(choice),
    db.emailUnsubscribe.findMany({ select: { email: true } }),
  ]);
  return uniqueRecipients(list, new Set(unsubscribed.map((u) => u.email)), mailMode() === "smtp");
}

export async function groupLabel(choice: GroupChoice): Promise<string> {
  if (choice.key === "course_students" && choice.courseId) {
    const course = await db.course.findUnique({ where: { id: choice.courseId }, select: { title: true } });
    return `Ученики курса «${course?.title ?? "—"}»`;
  }
  return MAILING_GROUPS[choice.key];
}

/**
 * Урок 5: ученик подключил бота поддержки и согласился на рассылку — письмо ему уходит в Telegram, а не на почту.
 * Остальным — на почту, как раньше.
 */
async function viaSupportBot(recipients: Recipient[]): Promise<Recipient[]> {
  const emails = recipients.filter((r) => !r.chatId && r.email).map((r) => r.email);
  if (emails.length === 0 || !supportBotToken()) return recipients;
  const contacts = await db.botContact.findMany({
    where: {
      bot: "support",
      blocked: false,
      consentAt: { not: null },
      mailingConsentAt: { not: null },
      user: { email: { in: emails }, banned: false },
    },
    select: { chatId: true, user: { select: { email: true } } },
  });
  const chatByEmail = new Map(contacts.map((c) => [c.user!.email.toLowerCase(), c.chatId]));
  return recipients.map((r) => {
    const chatId = !r.chatId ? chatByEmail.get(r.email.toLowerCase()) : undefined;
    return chatId ? { ...r, chatId, bot: "support" as const } : r;
  });
}

export type SendResult = { ok: true; total: number; sent: number; failed: number; demo: boolean; telegram?: number } | { ok: false; error: string };

/**
 * Отправка черновика. Повторное нажатие «Отправить» ничего не шлёт:
 * черновик переходит в «Отправляется» только один раз.
 */
export async function sendMailing(mailingId: string, actorId: string): Promise<SendResult> {
  const draft = await db.mailing.findUnique({ where: { id: mailingId }, select: { groupKey: true } });
  const viaTelegram = draft?.groupKey === "telegram_subscribers";
  const mode = mailMode();
  if (viaTelegram && !salesBotToken()) return { ok: false, error: "Бот продаж не подключён: добавьте TG_SALES_BOT_TOKEN в .env" };
  if (!viaTelegram && mode === "off" && !supportBotToken()) {
    return { ok: false, error: "Почта не подключена: заполните SMTP_HOST и другие настройки почты в .env" };
  }

  const started = await db.mailing.updateMany({ where: { id: mailingId, status: "draft" }, data: { status: "sending" } });
  if (started.count === 0) return { ok: false, error: "Эта рассылка уже отправлена или отменена" };

  const mailing = await db.mailing.findUniqueOrThrow({ where: { id: mailingId } });
  const recipients = await viaSupportBot(await recipientsFor({ key: mailing.groupKey as MailingGroupKey, courseId: mailing.courseId }));
  let sent = 0;
  let failed = 0;
  let telegram = 0;
  for (const r of recipients) {
    if (r.chatId) {
      const ok = await telegramApi(
        "sendMessage",
        { chat_id: r.chatId, text: composeTelegramMailing({ name: r.name, subject: mailing.subject, body: mailing.body }) },
        10_000,
        r.bot === "support" ? supportBotToken() : salesBotToken(),
      );
      if (ok) {
        sent++;
        telegram++;
      } else failed++;
      // Telegram разрешает боту не больше ~30 сообщений в секунду — идём спокойно
      await new Promise((resolve) => setTimeout(resolve, 100));
      continue;
    }
    // Почта не подключена — письма не уходят (а в Telegram рассылка ушла)
    if (mode === "off") {
      failed++;
      continue;
    }
    const ok = await sendMail({
      to: r.email,
      subject: mailing.subject,
      text: composeMailingLetter({
        name: r.name,
        body: mailing.body,
        unsubscribeUrl: siteUrl(`/unsubscribe?t=${unsubscribeToken(r.email)}`),
        schoolName: APP_NAME,
      }),
    });
    if (ok) sent++;
    else failed++;
    // Небольшая пауза, чтобы почтовый сервис не принял рассылку за спам
    if (mode === "smtp") await new Promise((resolve) => setTimeout(resolve, 300));
  }

  await db.mailing.update({
    where: { id: mailing.id },
    data: { status: "done", total: recipients.length, sent, failed, demo: !viaTelegram && mode === "demo", sentAt: new Date() },
  });
  await logAction({
    userId: actorId,
    action: "mailing.sent",
    entity: "mailing",
    entityId: mailing.id,
    details: { group: mailing.groupLabel, sent, failed },
  });
  return { ok: true, total: recipients.length, sent, failed, demo: !viaTelegram && mode === "demo", telegram };
}
