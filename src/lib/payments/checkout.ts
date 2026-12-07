import "server-only";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import type { Prisma } from "@/generated/prisma/client";
import { getActiveProvider, siteUrl } from "./index";

// Создание заказа и переход к оплате — общий для курсов (урок 4) и консультаций (урок 5).
// Сумма всегда приходит из базы, вызывающий код берёт её из курса или вида консультации.

export async function checkout(input: {
  user: { id: string; email: string };
  title: string;
  amount: Prisma.Decimal;
  description: string;
  courseId?: string;
  bookingId?: string;
  link?: string | null;
  // Куда вернуть ученика после оплаты (без адреса сайта)
  returnPath: string;
}): Promise<{ url: string; orderId: string }> {
  const provider = getActiveProvider();
  if (provider.name === "link" && !input.link) {
    throw new CheckoutError("Оплата пока недоступна. Напишите в школу.");
  }

  const order = await db.order.create({
    data: {
      userId: input.user.id,
      courseId: input.courseId,
      bookingId: input.bookingId,
      title: input.title,
      amount: input.amount,
      provider: provider.name,
    },
  });

  const separator = input.returnPath.includes("?") ? "&" : "?";
  const back = siteUrl(`${input.returnPath}${separator}order=${order.id}`);
  const payment = await provider.createPayment({
    orderId: order.id,
    amount: input.amount.toNumber(),
    description: input.description,
    email: input.user.email,
    successUrl: back,
    failUrl: back,
    notificationUrl: siteUrl(`/api/payments/notify/${provider.name}`),
    link: input.link,
  });

  if (payment.paymentId) {
    await db.order.update({ where: { id: order.id }, data: { providerPaymentId: payment.paymentId } });
  }
  await logAction({
    userId: input.user.id,
    action: "order.created",
    entity: "order",
    entityId: order.id,
    details: { title: input.title, amount: input.amount.toString(), provider: provider.name },
  });
  return { url: payment.paymentUrl, orderId: order.id };
}

// Ошибка с понятным текстом для пользователя
export class CheckoutError extends Error {}
