// Общий вид «переходника» к платёжному сервису.
// Кнопки, страницы и правила безопасности одинаковые для всех банков,
// а для каждого банка пишется только свой переходник (demo.ts, tbank.ts, link.ts…).

export type CreatePaymentInput = {
  orderId: string;
  // Сумма в рублях, уже взятая из базы
  amount: number;
  description: string;
  email: string;
  // Куда вернуть покупателя после оплаты
  successUrl: string;
  failUrl: string;
  // Куда банк пришлёт уведомление об оплате
  notificationUrl: string;
  // Ссылка на оплату из карточки курса (только для оплаты по ссылке)
  link?: string | null;
};

export type CreatePaymentResult = {
  // Номер платежа в банке (если банк его выдаёт)
  paymentId: string | null;
  // Страница оплаты, куда отправляем покупателя
  paymentUrl: string;
};

// Уведомление от банка после проверки подписи
export type PaymentNotification = {
  orderId: string;
  paymentId: string | null;
  // Сумма в копейках, как прислал банк, — сверяем с заказом
  amountKopecks: number | null;
  status: "paid" | "failed" | "refunded" | "other";
};

export interface PaymentProvider {
  // Короткое имя: demo, tbank, link
  readonly name: string;
  // Понятное название для интерфейса
  readonly title: string;
  // Можно ли оплатить автоматически (иначе владелец отмечает оплату вручную)
  readonly automatic: boolean;
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  // Проверяет подпись. Неверная подпись → null
  parseNotification(body: unknown): PaymentNotification | null;
  // Что ответить банку, чтобы он не присылал уведомление повторно
  notificationResponse(): Response;
}
