import "server-only";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { formatDateTime, formatMoney } from "@/lib/format";
import { paidCourseIds } from "@/lib/learning";
import { orderStatusLabel, siteUrl } from "@/lib/payments";
import { QUESTION_KINDS, type QuestionKind } from "@/lib/support-text";
import { notifyTelegram, supportBotToken, telegramApi } from "@/lib/telegram";

// Поддержка учеников (модуль автоматизации, урок 5): данные ученика для бота и вопросы куратору.
// Всё здесь — только про одного ученика, его id берётся из подключённого бота, а не из сообщения.

/** Курсы ученика с прогрессом. */
export async function myCoursesText(userId: string): Promise<string> {
  const paid = [...(await paidCourseIds(userId))];
  if (paid.length === 0) return `Оплаченных курсов пока нет. Выбрать курс: ${siteUrl("/purchases")}`;
  const [courses, done] = await Promise.all([
    db.course.findMany({
      where: { id: { in: paid } },
      orderBy: { title: "asc" },
      include: { lessons: { where: { published: true }, orderBy: { position: "asc" }, select: { id: true, title: true } } },
    }),
    db.lessonProgress.findMany({ where: { userId }, select: { lessonId: true } }),
  ]);
  const doneIds = new Set(done.map((d) => d.lessonId));
  return courses
    .map((c) => {
      const completed = c.lessons.filter((l) => doneIds.has(l.id)).length;
      const next = c.lessons.find((l) => !doneIds.has(l.id));
      return `«${c.title}»: пройдено ${completed} из ${c.lessons.length}${next ? `, следующий урок — «${next.title}»` : ", курс пройден"}`;
    })
    .join("\n");
}

export async function myBookingsText(userId: string): Promise<string> {
  const bookings = await db.booking.findMany({
    where: { userId, status: "active", startsAt: { gte: new Date() } },
    orderBy: { startsAt: "asc" },
    take: 3,
    include: { type: { select: { title: true } } },
  });
  if (bookings.length === 0) return `Записей на консультации нет. Записаться: ${siteUrl("/booking")}`;
  return bookings.map((b) => `${formatDateTime(b.startsAt)} — ${b.type.title}`).join("\n");
}

export async function myPaymentsText(userId: string): Promise<string> {
  const orders = await db.order.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 5 });
  if (orders.length === 0) return "Оплат пока не было.";
  return orders.map((o) => `${o.title} — ${formatMoney(o.amount.toNumber())}, ${orderStatusLabel(o.status).toLowerCase()}`).join("\n");
}

/** Вопрос куратору: сохраняем и сообщаем команде в бот школы. */
export async function createQuestion(userId: string, text: string, kind: QuestionKind): Promise<string> {
  const question = await db.supportQuestion.create({ data: { userId, text: text.slice(0, 2000), kind } });
  const [student, managers] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { name: true } }),
    db.user.findMany({ where: { role: "manager", banned: false, telegramChatId: { not: null } }, select: { id: true } }),
  ]);
  await logAction({ userId, action: "support.question", entity: "support_question", entityId: question.id, details: { kind: QUESTION_KINDS[kind] } });
  await notifyTelegram(
    `${QUESTION_KINDS[kind]} от ученика: ${student?.name ?? ""}\n${text.slice(0, 1000)}\n\nВсе вопросы: ${siteUrl("/questions")}`,
    { alsoUserIds: managers.map((m) => m.id), buttons: [[{ text: "Ответить ученику", callback_data: `support:reply:${question.id}` }]] },
  );
  return question.id;
}

export type AnswerResult = { ok: true; delivered: boolean } | { ok: false; error: string };

/**
 * Ответ куратора. Сохраняется в вопросе (ученик видит его в личном кабинете)
 * и, если ученик подключил бота поддержки, приходит ему в Telegram.
 */
export async function answerQuestion(questionId: string, answererId: string, text: string): Promise<AnswerResult> {
  const answer = text.trim().slice(0, 3000);
  if (!answer) return { ok: false, error: "Напишите ответ" };
  // Отвечаем только один раз: второй куратор увидит, что уже отвечено
  const updated = await db.supportQuestion.updateMany({
    where: { id: questionId, status: "open" },
    data: { status: "answered", answer, answeredById: answererId, answeredAt: new Date() },
  });
  if (updated.count === 0) return { ok: false, error: "На этот вопрос уже ответили" };
  const question = await db.supportQuestion.findUniqueOrThrow({ where: { id: questionId }, select: { userId: true, text: true } });
  await logAction({ userId: answererId, action: "support.answered", entity: "support_question", entityId: questionId });

  let delivered = false;
  const contact = await db.botContact.findFirst({ where: { bot: "support", userId: question.userId, blocked: false } });
  if (contact && supportBotToken()) {
    const message = `Ответ куратора на ваш вопрос «${question.text.slice(0, 100)}»:\n\n${answer}`;
    delivered = (await telegramApi("sendMessage", { chat_id: contact.chatId, text: message }, 10_000, supportBotToken())) !== null;
    if (delivered) await db.botMessage.create({ data: { contactId: contact.id, role: "expert", text: message } });
  }
  return { ok: true, delivered };
}
