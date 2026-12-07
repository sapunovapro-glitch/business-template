import type { CreatePaymentInput, CreatePaymentResult, PaymentProvider } from "./types";

// Оплата по ссылке банка (урок 4, уровень 1).
// Ссылку создают в личном кабинете банка и вставляют в карточку курса (поле «Ссылка на оплату»).
// Банк не сообщает сервису об оплате — владелец отмечает оплату вручную в разделе «Оплаты».

export const linkProvider: PaymentProvider = {
  name: "link",
  title: "Ссылка банка",
  automatic: false,

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    if (!input.link) throw new Error("У курса не указана ссылка на оплату");
    return { paymentId: null, paymentUrl: input.link };
  },

  parseNotification() {
    return null;
  },

  notificationResponse() {
    return new Response("Not supported", { status: 404 });
  },
};
