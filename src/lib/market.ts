import "server-only";
import { lookup } from "node:dns/promises";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { aiMode, runAgent } from "@/lib/ai";
import { maskContacts } from "@/lib/ai/mask";
import { APP_NAME } from "@/lib/config";
import { siteUrl } from "@/lib/payments";
import {
  countTopics,
  findOffers,
  htmlToText,
  isPrivateIp,
  isPublicUrl,
  median,
  priceOnPage,
  robotsAllows,
  type Offer,
  type Topic,
} from "@/lib/market-text";
import { botToken, sendTelegramMessage } from "@/lib/telegram";

// Конкуренты и аудитория (модуль автоматизации, урок 7).
// 1) Сервис сам открывает страницы конкурентов — только открытые и только если сайт разрешает роботам (robots.txt).
// 2) ИИ вытаскивает из текста курсы и цены. Чего нет на странице — оставляет пустым;
//    цену, которой нет в тексте страницы, сервис выбрасывает.
// 3) О чём спрашивает аудитория — по вопросам в ботах и заявках, без имён и контактов.
// 4) Выводы и идеи. Раз в неделю короткая версия приходит в бот школы.
// Личные данные со страниц конкурентов (отзывы с именами, контакты) не сохраняем: сохраняется только таблица предложений.

const USER_AGENT = "BusinessServiceBot/1.0 (сравнение цен онлайн-школ)";
const MAX_BYTES = 1_500_000;

type FetchResult = { ok: true; text: string } | { ok: false; status: "blocked" | "error"; error: string };

/** Адрес ведёт во внешний интернет, а не на сам сервер или во внутреннюю сеть. */
async function resolvesPublic(url: URL): Promise<boolean> {
  try {
    const addresses = await lookup(url.hostname, { all: true });
    return addresses.length > 0 && addresses.every((a) => !isPrivateIp(a.address));
  } catch {
    return false;
  }
}

async function readLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
}

/** Открыть страницу как робот: проверка адреса, robots.txt, не больше 3 переадресаций, ограничение размера. */
async function fetchPublicPage(address: string): Promise<FetchResult> {
  let url = new URL(address);
  for (let hop = 0; hop < 4; hop++) {
    if (!isPublicUrl(url.toString()) || !(await resolvesPublic(url))) return { ok: false, status: "error", error: "Адрес недоступен для сбора" };
    const robots = await fetch(new URL("/robots.txt", url), { headers: { "user-agent": USER_AGENT }, redirect: "follow", signal: AbortSignal.timeout(10_000) })
      .then(async (r) => (r.ok ? (await readLimited(r)).slice(0, 200_000) : ""))
      .catch(() => "");
    if (robots && !robotsAllows(robots, url.pathname + url.search)) {
      return { ok: false, status: "blocked", error: "Сайт запрещает роботам открывать эту страницу (robots.txt)" };
    }
    const response = await fetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "text/html" },
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    }).catch((error: unknown) => error as Error);
    if (response instanceof Error) return { ok: false, status: "error", error: "Страница не открылась" };
    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
      url = new URL(response.headers.get("location")!, url);
      continue;
    }
    if (response.status === 401 || response.status === 403) return { ok: false, status: "error", error: "Страница закрыта — нужен вход" };
    if (!response.ok) return { ok: false, status: "error", error: `Страница ответила ошибкой ${response.status}` };
    if (!(response.headers.get("content-type") ?? "").includes("html")) return { ok: false, status: "error", error: "Это не веб-страница" };
    return { ok: true, text: htmlToText(await readLimited(response)).slice(0, 30_000) };
  }
  return { ok: false, status: "error", error: "Слишком много переадресаций" };
}

/** Курсы и цены со страницы. Нейросеть видит текст без телефонов и почт. */
async function extractOffers(pageText: string): Promise<Offer[]> {
  let found: Offer[] = [];
  const result = await runAgent({
    purpose: "competitors",
    system: [
      "Ты вытаскиваешь со страницы онлайн-школы список платных курсов или тарифов для таблицы сравнения.",
      "Бери только то, что написано в тексте. Если поля нет — оставь пустую строку (price — null). Ничего не додумывай.",
      "price — число в рублях без пробелов, ровно как на странице. Имена людей, отзывы и контакты не записывай.",
      "Вызови save_offers один раз.",
    ].join("\n"),
    messages: [{ role: "user", text: maskContacts(pageText).slice(0, 20_000) }],
    tools: [
      {
        name: "save_offers",
        description: "Сохранить список курсов или тарифов со страницы",
        inputSchema: {
          type: "object",
          properties: {
            offers: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  course: { type: "string" },
                  price: { type: ["number", "null"] },
                  format: { type: "string", description: "онлайн, очно, в записи…" },
                  duration: { type: "string" },
                  includes: { type: "string", description: "что входит, коротко" },
                  feedback: { type: "string", description: "есть ли обратная связь от куратора" },
                },
                required: ["course"],
              },
            },
          },
          required: ["offers"],
        },
        run: async (input) => {
          const list = Array.isArray(input.offers) ? input.offers : [];
          found = list.slice(0, 20).map((o: Record<string, unknown>) => ({
            course: String(o.course ?? "").slice(0, 150),
            price: typeof o.price === "number" && Number.isFinite(o.price) ? o.price : null,
            format: String(o.format ?? "").slice(0, 60),
            duration: String(o.duration ?? "").slice(0, 60),
            includes: String(o.includes ?? "").slice(0, 300),
            feedback: String(o.feedback ?? "").slice(0, 100),
          }));
          return { ok: true };
        },
        final: true,
      },
    ],
    maxTokens: 1500,
    demo: async () => {
      found = findOffers(pageText);
      return { ok: true, text: "", toolCalls: [], usage: { input: 0, output: 0 } };
    },
  });
  if (!result.ok) found = findOffers(pageText);
  // Цены, которой нет на странице, в таблице не будет
  return found.filter((o) => o.course).map((o) => (o.price !== null && !priceOnPage(o.price, pageText) ? { ...o, price: null } : o));
}

export async function collectCompetitor(competitorId: string): Promise<{ status: string; offers: number; error?: string }> {
  const competitor = await db.competitor.findUnique({ where: { id: competitorId } });
  if (!competitor) return { status: "error", offers: 0, error: "Нет такого конкурента" };
  const page = await fetchPublicPage(competitor.url);
  if (!page.ok) {
    await db.competitorSnapshot.create({ data: { competitorId, status: page.status, error: page.error } });
    return { status: page.status, offers: 0, error: page.error };
  }
  const offers = await extractOffers(page.text);
  await db.competitorSnapshot.create({ data: { competitorId, status: "ok", offers } });
  return { status: "ok", offers: offers.length };
}

/** Собрать всех конкурентов. Между сайтами — пауза, чтобы не нагружать их. */
export async function collectAll(): Promise<{ ok: number; failed: number }> {
  const competitors = await db.competitor.findMany({ orderBy: { createdAt: "asc" }, take: 10 });
  let ok = 0;
  let failed = 0;
  for (const c of competitors) {
    const result = await collectCompetitor(c.id);
    if (result.status === "ok") ok++;
    else failed++;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return { ok, failed };
}

/** Последний удачный снимок каждого конкурента и предыдущий — чтобы видеть, как менялись цены. */
export async function latestOffers() {
  const competitors = await db.competitor.findMany({
    orderBy: { createdAt: "asc" },
    include: { snapshots: { orderBy: { fetchedAt: "desc" }, take: 10 } },
  });
  return competitors.map((c) => {
    const okSnapshots = c.snapshots.filter((s) => s.status === "ok");
    const current = okSnapshots[0];
    const previous = okSnapshots[1];
    const previousPrices = new Map(((previous?.offers ?? []) as Offer[]).map((o) => [o.course, o.price]));
    return {
      id: c.id,
      name: c.name,
      url: c.url,
      lastTry: c.snapshots[0] ?? null,
      fetchedAt: current?.fetchedAt ?? null,
      offers: ((current?.offers ?? []) as Offer[]).map((o) => ({ ...o, previousPrice: previousPrices.get(o.course) ?? null })),
    };
  });
}

/** Тексты вопросов аудитории за 30 дней — без имён, телефонов и почт. */
async function audienceTexts(): Promise<string[]> {
  const since = new Date(Date.now() - 30 * 24 * 3_600_000);
  const [messages, questions, comments] = await Promise.all([
    db.botMessage.findMany({ where: { role: "client", createdAt: { gte: since } }, select: { text: true }, orderBy: { createdAt: "desc" }, take: 300 }),
    db.supportQuestion.findMany({ where: { createdAt: { gte: since } }, select: { text: true }, take: 200 }),
    // Вопрос клиента из формы заявки — комментарий без автора-сотрудника
    db.leadComment.findMany({ where: { authorId: null, createdAt: { gte: since } }, select: { text: true }, take: 200 }),
  ]);
  return [...messages, ...questions, ...comments]
    .map((m) => maskContacts(m.text).slice(0, 300))
    .filter((t) => t.length >= 8 && !t.startsWith("/"));
}

type Insights = { topics: Topic[]; conclusions: string[]; ideas: string[] };

function simpleInsights(ourPrices: number[], theirPrices: number[], topics: Topic[]): Insights {
  const conclusions: string[] = [];
  const ideas: string[] = [];
  const ours = median(ourPrices);
  const theirs = median(theirPrices);
  if (ours !== null && theirs !== null) {
    const diff = Math.round(((ours - theirs) / theirs) * 100);
    conclusions.push(
      Math.abs(diff) < 10
        ? "Ваши цены примерно как у конкурентов."
        : diff > 0
          ? `Ваши курсы в среднем дороже конкурентов на ${diff}%. Покажите, за что эта цена: куратор, разборы, результат.`
          : `Ваши курсы в среднем дешевле конкурентов на ${-diff}%. Можно поднять цену или добавить премиум-тариф.`,
    );
  } else conclusions.push("Цен конкурентов пока нет — соберите данные кнопкой «Собрать сейчас».");
  if (topics[0]) conclusions.push(`Чаще всего спрашивают: «${topics[0].topic}» (${topics[0].count}).`);
  for (const t of topics.slice(0, 3)) {
    if (t.topic.startsWith("Цена")) ideas.push("Добавьте на страницу курса рассрочку или оплату частями и напишите о ней в рекламе.");
    if (t.topic.startsWith("Подойдёт")) ideas.push("Сделайте бесплатный вводный урок «для новичков» — он снимет главный страх.");
    if (t.topic.startsWith("Расписание")) ideas.push("Покажите расписание прямо на странице курса и в первом ответе бота.");
    if (t.topic.startsWith("Доступ")) ideas.push("Добавьте в базу знаний ответ «где найти уроки и записи» — бот поддержки ответит сам.");
    if (t.topic.startsWith("Сертификат")) ideas.push("Расскажите о сертификате в описании курса.");
    if (t.topic.startsWith("Куратор")) ideas.push("Сделайте обратную связь от куратора главным отличием в рекламе.");
    if (t.topic.startsWith("Результат")) ideas.push("Соберите 3–5 историй учеников с результатом и покажите их в рекламе.");
  }
  if (ideas.length === 0) ideas.push("Спросите 5–10 учеников, почему они выбрали вас, — это лучший текст для рекламы.");
  return { topics, conclusions, ideas: [...new Set(ideas)].slice(0, 5) };
}

async function insights(texts: string[], offers: Awaited<ReturnType<typeof latestOffers>>): Promise<Insights> {
  const courses = await db.course.findMany({
    where: { published: true },
    select: { title: true, price: true, format: true, durationWeeks: true },
  });
  const ourPrices = courses.map((c) => c.price.toNumber());
  const theirPrices = offers.flatMap((c) => c.offers.map((o) => o.price).filter((p): p is number => p !== null));
  const fallback = simpleInsights(ourPrices, theirPrices, countTopics(texts));
  if (aiMode() !== "claude") return fallback;

  let saved: Insights | null = null;
  const result = await runAgent({
    purpose: "market_report",
    system: [
      `Ты маркетолог онлайн-школы «${APP_NAME}». По данным ниже сделай краткий отчёт и вызови save_report.`,
      "topics — 3–7 частых тем вопросов аудитории с числом вопросов. conclusions — 3–5 выводов: где школа сильнее, где дороже или дешевле.",
      "ideas — 3–5 конкретных идей для продукта и рекламы. Опирайся только на данные, цены не выдумывай.",
    ].join("\n"),
    messages: [
      {
        role: "user",
        text: JSON.stringify({
          наши_курсы: courses.map((c) => ({ курс: c.title, цена: c.price.toNumber(), формат: c.format, недель: c.durationWeeks })),
          конкуренты: offers.map((c) => ({ школа: c.name, предложения: c.offers.map((o) => ({ курс: o.course, цена: o.price, формат: o.format, длительность: o.duration, входит: o.includes, куратор: o.feedback })) })),
          вопросы_аудитории: texts.slice(0, 200),
        }).slice(0, 60_000),
      },
    ],
    tools: [
      {
        name: "save_report",
        description: "Сохранить отчёт",
        inputSchema: {
          type: "object",
          properties: {
            topics: { type: "array", items: { type: "object", properties: { topic: { type: "string" }, count: { type: "number" } }, required: ["topic", "count"] } },
            conclusions: { type: "array", items: { type: "string" } },
            ideas: { type: "array", items: { type: "string" } },
          },
          required: ["topics", "conclusions", "ideas"],
        },
        run: async (input) => {
          const strings = (v: unknown) => (Array.isArray(v) ? v.map((s) => String(s).slice(0, 400)).filter(Boolean).slice(0, 5) : []);
          const topics = Array.isArray(input.topics)
            ? input.topics.slice(0, 7).map((t: Record<string, unknown>) => ({ topic: String(t.topic ?? "").slice(0, 80), count: Number(t.count) || 0 }))
            : [];
          saved = { topics, conclusions: strings(input.conclusions), ideas: strings(input.ideas) };
          return { ok: true };
        },
        final: true,
      },
    ],
    maxTokens: 1500,
    demo: async () => ({ ok: true, text: "", toolCalls: [], usage: { input: 0, output: 0 } }),
  });
  return result.ok && saved ? saved : fallback;
}

/** Новый отчёт: таблица уже собрана, добавляем темы аудитории, выводы и идеи. */
export async function buildMarketReport() {
  const [offers, texts] = await Promise.all([latestOffers(), audienceTexts()]);
  const found = await insights(texts, offers);
  return db.marketReport.create({ data: { topics: found.topics, conclusions: found.conclusions, ideas: found.ideas } });
}

/** Короткая версия для бота школы. */
export function marketReportText(report: { topics: unknown; conclusions: string[]; ideas: string[] }): string {
  const topics = (report.topics as Topic[]).slice(0, 3);
  return [
    "Отчёт о конкурентах и аудитории",
    "",
    ...report.conclusions.slice(0, 3).map((c) => `• ${c}`),
    ...(topics.length ? ["", "О чём спрашивают:", ...topics.map((t) => `• ${t.topic} — ${t.count}`)] : []),
    ...(report.ideas.length ? ["", "Идеи:", ...report.ideas.slice(0, 3).map((i) => `• ${i}`)] : []),
    "",
    `Таблица сравнения и полный отчёт: ${siteUrl("/competitors")}`,
  ].join("\n");
}

/** Собрать, сделать отчёт и прислать в бот школы. onlyChatId — кнопка в боте: только тому, кто нажал. */
export async function runMarketReport(options: { onlyChatId?: string; actorId?: string; collect?: boolean } = {}) {
  if (options.collect !== false) await collectAll();
  const report = await buildMarketReport();
  const text = marketReportText(report);
  let sent = 0;
  if (botToken()) {
    const chats = options.onlyChatId
      ? [options.onlyChatId]
      : (await db.user.findMany({ where: { role: "admin", banned: false, telegramChatId: { not: null } }, select: { telegramChatId: true } })).map((u) => u.telegramChatId!);
    for (const chatId of chats) if (await sendTelegramMessage(chatId, text)) sent++;
  }
  await logAction({ userId: options.actorId ?? null, action: "market.report", entity: "market_report", entityId: report.id, details: { sent } });
  return { report, sent };
}
