// Бот продаж (модуль автоматизации, урок 4): тексты и простые правила.
// Только вычисления, без базы — поэтому их легко проверить тестами.

export const SALES_BUTTONS = {
  courses: "Курсы",
  phone: "Оставить телефон",
  expert: "Позвать эксперта",
  docs: "Документы",
  forget: "Удалить мои данные",
} as const;

/** Постоянные кнопки под полем ввода. «Оставить телефон» сам отправляет номер — вводить руками не нужно. */
export const SALES_KEYBOARD = {
  keyboard: [
    [{ text: SALES_BUTTONS.courses }, { text: SALES_BUTTONS.phone, request_contact: true }],
    [{ text: SALES_BUTTONS.expert }, { text: SALES_BUTTONS.docs }],
    [{ text: SALES_BUTTONS.forget }],
  ],
  resize_keyboard: true,
};

// Сколько сообщений в час бот обрабатывает нейросетью от одного человека — защита от расходов
export const MAX_CLIENT_MESSAGES_PER_HOUR = 30;
export const MAX_CLIENT_MESSAGE_LENGTH = 2000;

export type SalesIntent = "expert" | "buy" | "price" | "other";

const lower = (s: string) => s.toLowerCase().replace(/ё/g, "е");

/** Что хочет человек — для учебного ИИ (настоящая нейросеть понимает это сама). */
export function detectSalesIntent(text: string): SalesIntent {
  const t = lower(text);
  if (/(эксперт|человек|менеджер|живой|позов|позвать|возврат|верн[иу]те деньги|жалоб|скидк|рассрочк)/.test(t)) return "expert";
  if (/(оплат|купить|куплю|беру|запиш|записать|хочу на курс|хочу курс|как попасть)/.test(t)) return "buy";
  if (/(цен[аыу]|стоит|стоимост|какие курсы|курсы|программ)/.test(t)) return "price";
  return "other";
}

/** Курс, который человек назвал (хотя бы одно значимое слово из названия). */
export function matchCourse<T extends { title: string }>(text: string, courses: T[]): T | null {
  const t = lower(text);
  let best: { course: T; score: number } | null = null;
  for (const course of courses) {
    const words = lower(course.title)
      .split(/[^a-zа-я0-9]+/)
      .filter((w) => w.length >= 3);
    const score = words.filter((w) => t.includes(w.slice(0, Math.max(3, w.length - 2)))).length;
    if (score > 0 && (!best || score > best.score)) best = { course, score };
  }
  return best?.course ?? null;
}

export function findEmail(text: string): string | null {
  const match = text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/);
  return match ? match[0].toLowerCase() : null;
}

const STOP_WORDS = new Set(["можно", "какой", "какая", "какие", "когда", "сколько", "если", "этот", "есть", "будет", "курса", "курсе", "после", "нужно", "через"]);

function keyWords(text: string): string[] {
  return lower(text)
    .split(/[^a-zа-я0-9]+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
    .map((w) => w.slice(0, 5));
}

/** Самая подходящая запись базы знаний — для учебного ИИ. Нужно хотя бы одно общее слово с заголовком. */
export function bestKnowledge<T extends { title: string; content: string }>(text: string, entries: T[]): T | null {
  const asked = new Set(keyWords(text));
  let best: { entry: T; score: number } | null = null;
  for (const entry of entries) {
    const titleHits = keyWords(entry.title).filter((w) => asked.has(w)).length;
    const contentHits = keyWords(entry.content).filter((w) => asked.has(w)).length;
    const score = titleHits * 2 + contentHits;
    if (titleHits > 0 && (!best || score > best.score)) best = { entry, score };
  }
  return best?.entry ?? null;
}

/** Пора ли напомнить об оплате: ссылка дана давно, напоминания ещё не было, сейчас день (10:00–20:59 по времени школы). */
export function reminderDue(
  contact: { paymentLinkAt: Date | null; remindedAt: Date | null },
  now: Date,
  hours: number,
  localHour: number,
): boolean {
  if (!contact.paymentLinkAt || contact.remindedAt) return false;
  if (localHour < 10 || localHour > 20) return false;
  return now.getTime() - contact.paymentLinkAt.getTime() >= hours * 3_600_000;
}

/** Первое слово имени — для обращения. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}
