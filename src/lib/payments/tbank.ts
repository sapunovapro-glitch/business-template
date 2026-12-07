import { createHash } from "node:crypto";
import type { CreatePaymentInput, CreatePaymentResult, PaymentNotification, PaymentProvider } from "./types";

// Переходник к интернет-эквайрингу Т-Банка (Т-Касса).
// Документация: https://www.tbank.ru/kassa/dev/payments/
// Настройки в .env: TBANK_TERMINAL_KEY, TBANK_PASSWORD (ключи из личного кабинета эквайринга).
// Для проверки используйте тестовый терминал — с ним деньги не списываются.
//
// Если банк перейдёт на сертификаты Минцифры, серверу нужно доверять им:
// переменная окружения NODE_EXTRA_CA_CERTS=/путь/к/russian_trusted_root_ca.pem (см. DEPLOY.md).

const API_URL = process.env.TBANK_API_URL || "https://securepay.tinkoff.ru/v2";

/**
 * Подпись запроса (Token) по правилам Т-Банка:
 * берём поля верхнего уровня (кроме вложенных объектов и самого Token), добавляем Password,
 * сортируем по названию, склеиваем значения подряд и считаем SHA-256.
 */
export function tbankToken(params: Record<string, unknown>, password: string): string {
  const pairs: Record<string, string> = { Password: password };
  for (const [key, value] of Object.entries(params)) {
    if (key === "Token" || value === undefined || value === null) continue;
    if (typeof value === "object") continue;
    pairs[key] = String(value);
  }
  const joined = Object.keys(pairs)
    .sort()
    .map((key) => pairs[key])
    .join("");
  return createHash("sha256").update(joined, "utf8").digest("hex");
}

function settings() {
  const terminalKey = process.env.TBANK_TERMINAL_KEY;
  const password = process.env.TBANK_PASSWORD;
  if (!terminalKey || !password) {
    throw new Error("Не заданы TBANK_TERMINAL_KEY и TBANK_PASSWORD в .env");
  }
  return { terminalKey, password };
}

// Сравнение подписей без утечки по времени
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const tbankProvider: PaymentProvider = {
  name: "tbank",
  title: "Т-Банк",
  automatic: true,

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    const { terminalKey, password } = settings();
    const amountKopecks = Math.round(input.amount * 100);

    const params: Record<string, unknown> = {
      TerminalKey: terminalKey,
      Amount: amountKopecks,
      OrderId: input.orderId,
      Description: input.description.slice(0, 140),
      NotificationURL: input.notificationUrl,
      SuccessURL: input.successUrl,
      FailURL: input.failUrl,
    };

    // Чек (54-ФЗ). Включается, если чеки пробивает касса Т-Банка: TBANK_RECEIPT="true"
    if (process.env.TBANK_RECEIPT === "true") {
      params.Receipt = {
        Email: input.email,
        Taxation: process.env.TBANK_TAXATION || "usn_income",
        Items: [
          {
            Name: input.description.slice(0, 128),
            Price: amountKopecks,
            Quantity: 1,
            Amount: amountKopecks,
            Tax: process.env.TBANK_TAX || "none",
            PaymentMethod: "full_payment",
            PaymentObject: "service",
          },
        ],
      };
    }

    const response = await fetch(`${API_URL}/Init`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...params, Token: tbankToken(params, password) }),
    });
    const data = (await response.json()) as {
      Success?: boolean;
      PaymentId?: string | number;
      PaymentURL?: string;
      ErrorCode?: string;
      Message?: string;
      Details?: string;
    };
    if (!data.Success || !data.PaymentURL) {
      // Подробности — в лог сервера, без ключей
      throw new Error(`Т-Банк не создал платёж: ${data.ErrorCode ?? "?"} ${data.Message ?? ""} ${data.Details ?? ""}`);
    }
    return { paymentId: data.PaymentId != null ? String(data.PaymentId) : null, paymentUrl: data.PaymentURL };
  },

  parseNotification(body: unknown): PaymentNotification | null {
    if (!body || typeof body !== "object") return null;
    const data = body as Record<string, unknown>;
    const terminalKey = process.env.TBANK_TERMINAL_KEY;
    const password = process.env.TBANK_PASSWORD;
    if (!terminalKey || !password) {
      console.error("[payments] уведомление Т-Банка, но ключи терминала не заданы в .env");
      return null;
    }
    if (data.TerminalKey !== terminalKey || typeof data.Token !== "string") return null;
    if (!safeEqual(tbankToken(data, password), data.Token)) return null;
    if (typeof data.OrderId !== "string") return null;

    const status = String(data.Status ?? "");
    return {
      orderId: data.OrderId,
      paymentId: data.PaymentId != null ? String(data.PaymentId) : null,
      amountKopecks: typeof data.Amount === "number" ? data.Amount : Number(data.Amount ?? NaN) || null,
      status:
        status === "CONFIRMED" && data.Success === true
          ? "paid"
          : status === "REJECTED" || status === "AUTH_FAIL" || status === "DEADLINE_EXPIRED"
            ? "failed"
            : status === "REFUNDED"
              ? "refunded"
              : "other",
    };
  },

  // Т-Банк ждёт ответ «OK», иначе повторяет уведомление
  notificationResponse() {
    return new Response("OK", { status: 200, headers: { "Content-Type": "text/plain" } });
  },
};
