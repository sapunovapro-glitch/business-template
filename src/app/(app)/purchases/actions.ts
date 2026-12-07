"use server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getActiveProvider, processNotification } from "@/lib/payments";
import { checkout, CheckoutError } from "@/lib/payments/checkout";
import { demoProvider, demoSignature } from "@/lib/payments/demo";
import { checkPermission, getCurrentUser } from "@/lib/session";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// Оплата курса учеником.
// Главное правило: сумма берётся из базы, а не из браузера. Из формы приходит только номер курса.

const startSchema = z.object({ courseId: z.string().min(1) });

export async function startPayment(input: unknown): Promise<ActionResult<{ url: string }>> {
  const access = await checkPermission("purchases.view");
  if (!access.ok) return access;
  const user = access.user;

  const parsed = startSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  const course = await db.course.findFirst({
    where: { id: parsed.data.courseId, published: true },
    select: { id: true, title: true, price: true, paymentLink: true },
  });
  if (!course) return { ok: false, error: "Курс не найден" };

  const already = await db.order.findFirst({ where: { userId: user.id, courseId: course.id, status: "paid" }, select: { id: true } });
  if (already) return { ok: false, error: "Этот курс уже оплачен" };

  try {
    const { url } = await checkout({
      user,
      title: course.title,
      amount: course.price,
      description: `Оплата курса «${course.title}»`,
      courseId: course.id,
      link: course.paymentLink,
      returnPath: "/purchases",
    });
    return { ok: true, data: { url } };
  } catch (error) {
    if (error instanceof CheckoutError) return { ok: false, error: error.message };
    return unexpectedError("purchases.start", error);
  }
}

// ─── Учебная касса ──────────────────────────────────────────────────────

const demoSchema = z.object({ orderId: z.string().min(1), result: z.enum(["paid", "failed"]) });

/**
 * Кнопки на странице учебной кассы. Касса «присылает» уведомление с подписью —
 * и оно проходит ту же проверку, что и уведомление настоящего банка.
 */
export async function demoPay(input: unknown): Promise<ActionResult<{ url: string }>> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Нужно войти в систему" };
  // Учебная касса работает, только пока она включена в настройках
  if (getActiveProvider().name !== "demo") return { ok: false, error: "Учебная касса выключена" };

  const parsed = demoSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { orderId, result } = parsed.data;

  // Платить можно только за свой заказ
  const order = await db.order.findFirst({ where: { id: orderId, userId: user.id, provider: "demo" } });
  if (!order) return { ok: false, error: "Заказ не найден" };

  const amountKopecks = Math.round(order.amount.toNumber() * 100);
  const notification = demoProvider.parseNotification({
    orderId,
    amountKopecks,
    status: result,
    signature: demoSignature(orderId, amountKopecks, result),
  });
  if (!notification) return { ok: false, error: "Не удалось проверить оплату" };

  await processNotification(demoProvider, notification);
  // Вернуть туда, откуда пришли: оплата консультации — к записи, курса — к покупкам
  const back = order.bookingId ? "/booking" : "/purchases";
  return { ok: true, data: { url: `${back}?order=${orderId}` } };
}
