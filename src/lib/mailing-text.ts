// Рассылки (модуль автоматизации, урок 2): тексты писем и разбор того, что эксперт написал боту.
// Только вычисления, без базы — поэтому их легко проверить тестами.

export const MAILING_GROUPS = {
  all_students: "Все ученики",
  course_students: "Ученики курса",
  leads_unpaid: "Оставили заявку и не оплатили",
  bookings_tomorrow: "Записаны на консультацию завтра",
  // Модуль автоматизации, урок 4: рассылка в Telegram тем, кто согласился в боте продаж
  telegram_subscribers: "Подписчики бота продаж (в Telegram)",
} as const;

export type MailingGroupKey = keyof typeof MAILING_GROUPS;

export function isMailingGroup(value: unknown): value is MailingGroupKey {
  return typeof value === "string" && value in MAILING_GROUPS;
}

export const MAILING_STATUS_LABELS: Record<string, string> = {
  draft: "Черновик",
  sending: "Отправляется",
  done: "Отправлена",
  canceled: "Отменена",
};

export const MAX_SUBJECT = 120;
export const MAX_BODY = 4000;

/** Первая строка сообщения — тема письма, остальное — текст. Одна строка — она же и тема, и текст. */
export function splitMailingText(raw: string): { subject: string; body: string } | null {
  const text = raw.replace(/\r\n/g, "\n").trim();
  if (!text) return null;
  const [first, ...rest] = text.split("\n");
  const subject = first.trim().slice(0, MAX_SUBJECT);
  const body = (rest.join("\n").trim() || first.trim()).slice(0, MAX_BODY);
  if (!subject || !body) return null;
  return { subject, body };
}

/** Письмо одному получателю: обращение по имени, текст, ссылка «Отписаться». */
export function composeMailingLetter(options: { name: string; body: string; unsubscribeUrl: string; schoolName: string }): string {
  const name = options.name.trim().split(/\s+/)[0];
  const greeting = name ? `Здравствуйте, ${name}!` : "Здравствуйте!";
  return [
    greeting,
    "",
    options.body,
    "",
    `— ${options.schoolName}`,
    "",
    `Не хотите получать такие письма? Отписаться: ${options.unsubscribeUrl}`,
  ].join("\n");
}

// chatId — получатель в Telegram (урок 4): ему уходит сообщение в бот продаж, а не письмо
// bot — через какого бота: sales — бот продаж (урок 4), support — бот поддержки (урок 5)
export type Recipient = { email: string; name: string; chatId?: string; bot?: "sales" | "support" };

/** Учебные адреса тестовых данных (anna@example.com, …@test.local): настоящей почтой на них не пишем. */
export function isTestAddress(email: string): boolean {
  return /@(example\.(com|org|net)|[^@]*\.(local|test|example))$/i.test(email.trim());
}

/**
 * Один адрес — одно письмо: убираем дубли (регистр не важен) и тех, кто отписался.
 * skipTestAddresses — когда подключена настоящая почта, учебные адреса пропускаем, чтобы не получать «письмо не доставлено».
 */
export function uniqueRecipients(list: Recipient[], unsubscribed: Set<string>, skipTestAddresses = false): Recipient[] {
  const seen = new Set<string>();
  const result: Recipient[] = [];
  for (const r of list) {
    const email = r.email.trim().toLowerCase();
    if (!email.includes("@") || seen.has(email) || unsubscribed.has(email)) continue;
    if (skipTestAddresses && isTestAddress(email)) continue;
    seen.add(email);
    result.push({ email, name: r.name });
  }
  return result;
}

/** Сообщение рассылки в Telegram (урок 4): обращение по имени, тема, текст и как отписаться. */
export function composeTelegramMailing(options: { name: string; subject: string; body: string }): string {
  const name = options.name.trim().split(/\s+/)[0];
  return [name ? `${name}, здравствуйте!` : "Здравствуйте!", "", options.subject, "", options.body, "", "Не хотите получать новости — /stop"].join("\n");
}

const toLower = (s: string) => s.toLowerCase().replace(/ё/g, "е");

/** Учебный ИИ: эксперт назвал курс («курса по …», «курс «…»»), которого нет в каталоге. */
export function unknownCourse(request: string, titles: string[]): string | null {
  // Название — до «про/о/об/что» или знака препинания: «курса по японскому языку про урок» → «японскому языку»
  const match = request.match(/курс[а-я]*\s+(?:по\s+([^,.!?]+?)(?=\s+(?:про|о|об|что|насчёт|насчет)\s|[,.!?]|$)|«([^»]+)»)/i);
  const named = (match?.[1] ?? match?.[2])?.trim();
  if (!named) return null;
  const words = toLower(named)
    .split(/[^a-zа-яё0-9]+/i)
    .filter((w) => w.length >= 4)
    .map((w) => w.slice(0, Math.max(4, w.length - 2)));
  const known = titles.some((t) => words.some((w) => toLower(t).includes(w)));
  if (known) return null;
  return match?.[1] ? `по ${named}` : named;
}
