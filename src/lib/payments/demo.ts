import { createHmac } from "node:crypto";
import type { CreatePaymentInput, CreatePaymentResult, PaymentNotification, PaymentProvider } from "./types";

// Учебная касса — тренажёр вместо банка.
// Ведёт себя как настоящий платёжный сервис: открывает страницу оплаты и присылает
// уведомление с подписью. Только денег и банка нет. Нужна, чтобы пройти урок без эквайринга
// и проверить правила безопасности. На рабочем сервере с настоящими клиентами не используется.

function secret(): string {
  // Ключ подписи выводим из секрета сессий, чтобы ничего не настраивать отдельно
  const base = process.env.BETTER_AUTH_SECRET;
  if (!base) throw new Error("Не задан BETTER_AUTH_SECRET в .env");
  return `demo-payments:${base}`;
}

/** Подпись уведомления учебной кассы. */
export function demoSignature(orderId: string, amountKopecks: number, status: string): string {
  return createHmac("sha256", secret()).update(`${orderId}|${amountKopecks}|${status}`).digest("hex");
}

export const demoProvider: PaymentProvider = {
  name: "demo",
  title: "Учебная касса",
  automatic: true,

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    // Страница учебной кассы — внутри нашего же сервиса
    return { paymentId: `demo-${input.orderId}`, paymentUrl: `/pay/demo/${input.orderId}` };
  },

  parseNotification(body: unknown): PaymentNotification | null {
    if (!body || typeof body !== "object") return null;
    const data = body as Record<string, unknown>;
    const { orderId, amountKopecks, status, signature } = data;
    if (typeof orderId !== "string" || typeof amountKopecks !== "number" || typeof status !== "string") return null;
    if (typeof signature !== "string" || signature !== demoSignature(orderId, amountKopecks, status)) return null;
    return {
      orderId,
      paymentId: `demo-${orderId}`,
      amountKopecks,
      status: status === "paid" ? "paid" : status === "failed" ? "failed" : "other",
    };
  },

  notificationResponse() {
    return new Response("OK", { status: 200 });
  },
};
