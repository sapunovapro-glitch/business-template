import "server-only";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { APP_NAME } from "@/lib/config";
import { mailMode, sendMail } from "@/lib/mail";
import { siteUrl } from "@/lib/payments";
import { dateKey, nextDateKey, zonedToUtc } from "@/lib/schedule";
import { unsubscribeToken } from "@/lib/unsubscribe";
import {
  MAILING_GROUPS,
  composeMailingLetter,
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
  }
}

export async function recipientsFor(choice: GroupChoice): Promise<Recipient[]> {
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

export type SendResult = { ok: true; total: number; sent: number; failed: number; demo: boolean } | { ok: false; error: string };

/**
 * Отправка черновика. Повторное нажатие «Отправить» ничего не шлёт:
 * черновик переходит в «Отправляется» только один раз.
 */
export async function sendMailing(mailingId: string, actorId: string): Promise<SendResult> {
  const mode = mailMode();
  if (mode === "off") return { ok: false, error: "Почта не подключена: заполните SMTP_HOST и другие настройки почты в .env" };

  const started = await db.mailing.updateMany({ where: { id: mailingId, status: "draft" }, data: { status: "sending" } });
  if (started.count === 0) return { ok: false, error: "Эта рассылка уже отправлена или отменена" };

  const mailing = await db.mailing.findUniqueOrThrow({ where: { id: mailingId } });
  const recipients = await recipientsFor({ key: mailing.groupKey as MailingGroupKey, courseId: mailing.courseId });
  let sent = 0;
  let failed = 0;
  for (const r of recipients) {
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
    data: { status: "done", total: recipients.length, sent, failed, demo: mode === "demo", sentAt: new Date() },
  });
  await logAction({
    userId: actorId,
    action: "mailing.sent",
    entity: "mailing",
    entityId: mailing.id,
    details: { group: mailing.groupLabel, sent, failed },
  });
  return { ok: true, total: recipients.length, sent, failed, demo: mode === "demo" };
}
