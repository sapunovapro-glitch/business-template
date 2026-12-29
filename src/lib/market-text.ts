// Конкуренты и аудитория (модуль автоматизации, урок 7): разбор страниц, правила robots.txt,
// поиск цен и тем вопросов. Только вычисления, без базы и интернета — их легко проверить тестами.

export type Offer = {
  course: string;
  price: number | null;
  format: string;
  duration: string;
  includes: string;
  feedback: string;
};

export type Topic = { topic: string; count: number };

/** Текст страницы без разметки, скриптов и стилей. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/**
 * Можно ли роботу открыть страницу по правилам сайта (robots.txt).
 * Смотрим правила для всех роботов («User-agent: *»): самый длинный подходящий Allow или Disallow побеждает.
 */
export function robotsAllows(robotsTxt: string, path: string): boolean {
  const rules: { allow: boolean; prefix: string }[] = [];
  let forAll = false;
  let groupStarted = false;
  for (const raw of robotsTxt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const match = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const value = match[2].trim();
    if (key === "user-agent") {
      if (groupStarted) {
        forAll = false;
        groupStarted = false;
      }
      if (value === "*") forAll = true;
      continue;
    }
    groupStarted = true;
    if (!forAll) continue;
    if (key === "disallow" && value) rules.push({ allow: false, prefix: value });
    if (key === "allow" && value) rules.push({ allow: true, prefix: value });
  }
  let best: { allow: boolean; prefix: string } | null = null;
  for (const rule of rules) {
    const prefix = rule.prefix.replace(/\*$/, "");
    if (!path.startsWith(prefix.replace(/\$$/, ""))) continue;
    if (!best || prefix.length > best.prefix.length || (prefix.length === best.prefix.length && rule.allow)) best = { ...rule, prefix };
  }
  return best ? best.allow : true;
}

/** Адрес можно скачивать: только http(s), без логинов в адресе, не внутренние адреса. */
export function isPublicUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password) return false;
  if (url.port && url.port !== "80" && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (!host.includes(".")) return false;
  return !isPrivateIp(host);
}

/** Внутренние адреса (сам сервер, домашняя или облачная сеть) — туда сервис ходить не должен. */
export function isPrivateIp(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "");
  const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (h.includes(":")) {
    const lower = h.toLowerCase();
    return lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80") || lower.startsWith("::ffff:");
  }
  return false;
}

/** Цена есть на странице: число встречается в тексте (с пробелами между разрядами или без). */
export function priceOnPage(price: number, pageText: string): boolean {
  const digits = pageText.replace(/(\d)[\s\u00a0.](?=\d{3}\b)/g, "$1");
  return new RegExp(`(^|\\D)${Math.round(price)}(\\D|$)`).test(digits);
}

const PRICE_RE = /(\d{1,3}(?:[ \u00a0.]\d{3})+|\d{3,7})\s*(?:₽|руб\.?|р\.)/gi;

/** Учебный ИИ: находит цены и ближайшее название над ними. Чего нет — оставляет пустым. */
export function findOffers(pageText: string): Offer[] {
  const lines = pageText.split("\n").map((l) => l.trim()).filter(Boolean);
  const offers: Offer[] = [];
  for (let i = 0; i < lines.length && offers.length < 12; i++) {
    PRICE_RE.lastIndex = 0;
    const match = PRICE_RE.exec(lines[i]);
    if (!match) continue;
    const price = Number(match[1].replace(/[ \u00a0.]/g, ""));
    if (!(price >= 100 && price <= 5_000_000)) continue;
    // Название — сама строка до цены или ближайшая строка выше
    const before = lines[i].slice(0, match.index).replace(/[—:–-]\s*$/, "").trim();
    const course = (before.length >= 3 ? before : (lines[i - 1] ?? "")).slice(0, 120);
    const around = [lines[i - 1], lines[i], lines[i + 1], lines[i + 2]].filter(Boolean).join(" ").toLowerCase();
    const duration = around.match(/(\d+)\s*(недел[ьи]?|месяц(?:а|ев)?|урок(?:а|ов)?|занят(?:ие|ия|ий))/);
    offers.push({
      course,
      price,
      format: /онлайн|online/.test(around) ? "онлайн" : /офлайн|очно/.test(around) ? "очно" : "",
      duration: duration ? `${duration[1]} ${duration[2]}` : "",
      includes: "",
      feedback: /куратор|обратн[а-я]+ связ|проверк[а-я]* (дз|домашн)/.test(around) ? "есть" : "",
    });
  }
  return offers;
}

const TOPIC_WORDS: Record<string, RegExp> = {
  "Цена, скидки, рассрочка": /(цен[аыу]|стоит|стоимост|скидк|рассрочк|дорого|оплат)/,
  "Подойдёт ли новичку": /(новичк|с нуля|начина|без опыта|подойд)/,
  "Расписание и время": /(во сколько|когда|распис|время|сколько длит|сроки)/,
  "Доступ к урокам и записи": /(доступ|урок|запис[ьи] (вебинар|эфир|занят)|где найти|не открыва)/,
  "Возврат денег": /(возврат|верн[иу]те|вернуть деньги)/,
  "Сертификат": /(сертификат|диплом|удостоверен)/,
  "Куратор и обратная связь": /(куратор|обратн[а-я]+ связ|проверк|домашн)/,
  "Результат и трудоустройство": /(результат|зарабат|клиент|работ[уа]|трудоустр)/,
};

/** Учебный ИИ: раскладывает вопросы по темам и считает, каких больше. */
export function countTopics(texts: string[]): Topic[] {
  const counts = new Map<string, number>();
  for (const text of texts) {
    const t = text.toLowerCase().replace(/ё/g, "е");
    for (const [topic, re] of Object.entries(TOPIC_WORDS)) if (re.test(t)) counts.set(topic, (counts.get(topic) ?? 0) + 1);
  }
  return [...counts.entries()].map(([topic, count]) => ({ topic, count })).sort((a, b) => b.count - a.count);
}

/** Медиана — «типичная» цена: одна очень дорогая программа не перекосит сравнение. */
export function median(values: number[]): number | null {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}
