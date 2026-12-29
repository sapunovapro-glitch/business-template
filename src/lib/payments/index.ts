import "server-only";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { formatMoney } from "@/lib/format";
import { notifyTelegram } from "@/lib/telegram";
import { markLeadsPaid } from "@/lib/sales-paid";
import { demoProvider } from "./demo";
import { linkProvider } from "./link";
import { tbankProvider } from "./tbank";
import type { PaymentNotification, PaymentProvider } from "./types";

// Модуль оплаты. Какой банк используется — решает настройка PAYMENT_PROVIDER в .env:
//   demo  — учебная касса (по умолчанию, без банка и денег)
//   tbank — Т-Банк
//   link  — ссылка банка, оплату отмечает владелец вручную
// Чтобы подключить другой банк, напишите переходник по образцу tbank.ts и добавьте его сюда.

const PROVIDERS: Record<string, PaymentProvider> = {
  demo: demoProvider,
  tbank: tbankProvider,
  link: linkProvider,
};

export function getProviderByName(name: string): PaymentProvider | null {
  return PROVIDERS[name] ?? null;
}

export function getActiveProvider(): PaymentProvider {
  return PROVIDERS[process.env.PAYMENT_PROVIDER || "demo"] ?? demoProvider;
}

// Адрес сайта для ссылок возврата и уведомлений
export function siteUrl(path: string): string {
  const base = (process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/$/, "");
  return `${base}${path}`;
}

export const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: "Ждёт оплаты",
  paid: "Оплачен",
  failed: "Оплата не прошла",
  canceled: "Отменён",
  refunded: "Возврат",
};

export function orderStatusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status] ?? status;
}

export type ProcessResult = "ok" | "not_found" | "amount_mismatch" | "ignored";

/**
 * Обработка уведомления банка — единственное место, где заказ становится «Оплачен».
 * Подпись уже проверена переходником. Здесь сверяем заказ и сумму и защищаемся от повторов.
 */
export async function processNotification(
  provider: PaymentProvider,
  notification: PaymentNotification,
): Promise<ProcessResult> {
  const order = await db.order.findUnique({ where: { id: notification.orderId } });
  if (!order || order.provider !== provider.name) return "not_found";

  // Сумма из уведомления должна совпасть с суммой заказа из базы
  const expected = Math.round(order.amount.toNumber() * 100);
  if (notification.amountKopecks !== null && notification.amountKopecks !== expected) {
    console.error(`[payments] сумма не совпала: заказ ${order.id}, ждали ${expected}, пришло ${notification.amountKopecks}`);
    return "amount_mismatch";
  }

  if (notification.status === "paid") {
    // Повторное уведомление не создаёт вторую оплату: меняем статус, только если заказ ещё не оплачен
    const updated = await db.order.updateMany({
      where: { id: order.id, status: { in: ["pending", "failed"] } },
      data: { status: "paid", paidAt: new Date(), providerPaymentId: notification.paymentId ?? order.providerPaymentId },
    });
    if (updated.count === 0) return "ignored";
    await logAction({
      userId: order.userId,
      action: "order.paid",
      entity: "order",
      entityId: order.id,
      details: { title: order.title, amount: order.amount.toString(), provider: provider.name },
    });
    // Модуль автоматизации, урок 2: эксперт сразу узнаёт об оплате в боте школы
    const payer = await db.user.findUnique({ where: { id: order.userId }, select: { name: true, email: true } });
    await notifyTelegram(`Новая оплата: ${formatMoney(order.amount.toNumber())}\n${order.title}\n${payer?.name ?? ""}`.trim());
    // Модуль автоматизации, урок 4: заявка с той же почтой становится «Оплачено», бот продаж благодарит
    if (payer?.email) await markLeadsPaid(payer.email, order.title);
    return "ok";
  }

  if (notification.status === "failed") {
    const updated = await db.order.updateMany({ where: { id: order.id, status: "pending" }, data: { status: "failed" } });
    if (updated.count > 0) {
      await logAction({ userId: order.userId, action: "order.failed", entity: "order", entityId: order.id, details: { title: order.title } });
    }
    return "ok";
  }

  if (notification.status === "refunded") {
    const updated = await db.order.updateMany({ where: { id: order.id, status: "paid" }, data: { status: "refunded" } });
    if (updated.count > 0) {
      await logAction({ userId: order.userId, action: "order.refunded", entity: "order", entityId: order.id, details: { title: order.title } });
    }
    return "ok";
  }

  return "ignored";
}
