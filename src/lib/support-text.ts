// Бот поддержки учеников (модуль автоматизации, урок 5): тексты и простые правила.
// Только вычисления, без базы — поэтому их легко проверить тестами.

export const SUPPORT_BUTTONS = {
  courses: "Мои курсы",
  booking: "Моя запись",
  payments: "Оплаты",
  curator: "Вопрос куратору",
} as const;

export const SUPPORT_KEYBOARD = {
  keyboard: [
    [{ text: SUPPORT_BUTTONS.courses }, { text: SUPPORT_BUTTONS.booking }],
    [{ text: SUPPORT_BUTTONS.payments }, { text: SUPPORT_BUTTONS.curator }],
  ],
  resize_keyboard: true,
};

export const QUESTION_KINDS = {
  question: "Вопрос",
  refund: "Возврат",
  complaint: "Жалоба",
} as const;

export type QuestionKind = keyof typeof QUESTION_KINDS;

export function isQuestionKind(value: unknown): value is QuestionKind {
  return typeof value === "string" && value in QUESTION_KINDS;
}

export const QUESTION_STATUS_LABELS: Record<string, string> = { open: "Ждёт ответа", answered: "Отвечен" };

export type SupportIntent = QuestionKind | "courses" | "booking" | "payments" | "other";

const lower = (s: string) => s.toLowerCase().replace(/ё/g, "е");

/**
 * Что спрашивает ученик — для учебного ИИ. Возврат и жалоба важнее всего:
 * их бот никогда не решает сам, а сразу передаёт куратору.
 */
export function detectSupportIntent(text: string): SupportIntent {
  const t = lower(text);
  if (/(возврат|верн[иуё]те|вернуть деньги|деньги назад|отказаться от курса)/.test(t)) return "refund";
  if (/(жалоб|недовол|ужасн|обман|безобраз|претензи)/.test(t)) return "complaint";
  if (/(запис|консультац|созвон|встреч)/.test(t)) return "booking";
  if (/(оплат|чек|платеж|списал|заплатил)/.test(t)) return "payments";
  if (/(курс|урок|доступ|прогресс|сколько осталось|пройден)/.test(t)) return "courses";
  return "other";
}
