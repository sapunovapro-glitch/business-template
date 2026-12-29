import "server-only";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { aiMode, runAgent } from "@/lib/ai";
import { schoolFigures } from "@/lib/figures";
import { siteUrl } from "@/lib/payments";
import { dateKey, SCHOOL_TIME_ZONE, weekday, zonedToUtc } from "@/lib/schedule";
import {
  isReportMetric,
  parseTime,
  reportLines,
  reportText,
  shiftDateKey,
  simpleConclusions,
  type ReportFigures,
  type ReportKind,
} from "@/lib/report-text";
import { botToken, sendTelegramMessage } from "@/lib/telegram";
import { runMarketReport } from "@/lib/market";

// Утренняя сводка руководителю (модуль автоматизации, урок 6).
// Каждое утро в бот школы — цифры за вчера, по понедельникам — отчёт за неделю.
// Цифры считает сервис (тем же кодом, что дашборд). Нейросеть получает только готовые итоги
// и пишет 2–3 вывода — цифры она не меняет. Одна и та же сводка не приходит дважды.

export async function getReportSettings() {
  return db.reportSettings.upsert({ where: { id: "main" }, create: { id: "main" }, update: {} });
}

const dayFormat = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: SCHOOL_TIME_ZONE });

/** За какой отрезок сводка: «вчера» или «последние 7 дней» по времени школы. */
export function reportPeriod(kind: ReportKind, now: Date) {
  const today = dateKey(now);
  if (kind === "daily") {
    const day = shiftDateKey(today, 1);
    return {
      periodKey: day,
      from: zonedToUtc(day, 0),
      to: zonedToUtc(today, 0),
      previousFrom: undefined as Date | undefined,
      label: dayFormat.format(zonedToUtc(day, 720)),
    };
  }
  const first = shiftDateKey(today, 7);
  const last = shiftDateKey(today, 1);
  return {
    periodKey: today,
    from: zonedToUtc(first, 0),
    to: zonedToUtc(today, 0),
    previousFrom: zonedToUtc(shiftDateKey(today, 14), 0) as Date | undefined,
    label: `${dayFormat.format(zonedToUtc(first, 720))} — ${dayFormat.format(zonedToUtc(last, 720))}`,
  };
}

async function collect(from: Date, to: Date): Promise<ReportFigures> {
  const [figures, questions, questionsOpen] = await Promise.all([
    schoolFigures(from, to),
    db.supportQuestion.count({ where: { createdAt: { gte: from, lt: to } } }),
    db.supportQuestion.count({ where: { status: "open" } }),
  ]);
  return {
    leads: figures.leads,
    leadsPaid: figures.leadsPaid,
    payments: figures.payments,
    revenue: figures.revenue,
    students: figures.newStudents,
    questions,
    questionsOpen,
  };
}

/** 2–3 вывода. Нейросеть видит только числа — ни имён, ни контактов. */
async function conclusions(figures: ReportFigures, previous?: ReportFigures): Promise<string[]> {
  if (aiMode() !== "claude") return simpleConclusions(figures, previous);
  const result = await runAgent({
    purpose: "report",
    system: [
      "Ты помогаешь владельцу онлайн-школы понять цифры за период.",
      "Напиши 2–3 коротких вывода, каждый с новой строки, начиная с «- ». Только то, что следует из цифр.",
      "Не пересчитывай и не меняй цифры, не выдумывай причин, которых не видно. Можно предложить одно простое действие.",
    ].join("\n"),
    messages: [{ role: "user", text: JSON.stringify({ этот_период: figures, прошлый_период: previous ?? null }) }],
    tools: [],
    maxTokens: 300,
    demo: async () => ({ ok: true, text: "", toolCalls: [], usage: { input: 0, output: 0 } }),
  });
  if (!result.ok) return simpleConclusions(figures, previous);
  const lines = result.text
    .split("\n")
    .map((l) => l.replace(/^\s*([-•*]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 3);
  return lines.length ? lines : simpleConclusions(figures, previous);
}

/**
 * Текст сводки: для эксперта и для кураторов (без оплат и выручки).
 * preview — для страницы «Сводки»: выводы без нейросети, чтобы просмотр ничего не стоил.
 */
export async function buildReport(kind: ReportKind, now = new Date(), preview = false): Promise<{ expert: string; team: string; periodKey: string }> {
  const settings = await getReportSettings();
  const metrics = settings.metrics.filter(isReportMetric);
  const period = reportPeriod(kind, now);
  const figures = await collect(period.from, period.to);
  const previous = period.previousFrom ? await collect(period.previousFrom, period.from) : undefined;
  const found = preview ? simpleConclusions(figures, previous) : await conclusions(figures, previous);
  const common = { kind, periodLabel: period.label, dashboardUrl: siteUrl("/dashboard") };
  return {
    periodKey: period.periodKey,
    expert: reportText({ ...common, lines: reportLines(figures, metrics, true, previous), conclusions: found }),
    team: reportText({ ...common, lines: reportLines(figures, metrics, false, previous), conclusions: [] }),
  };
}

/**
 * Отправить сводку. scheduled — по расписанию: сначала отмечаем, что сводка за этот день ушла,
 * и если отметка уже есть — не шлём (так сводка не придёт дважды, даже если сервис перезапустили).
 * onlyChatId — «Сводка сейчас» из бота: только тому, кто нажал.
 */
export async function sendReport(kind: ReportKind, options: { now?: Date; scheduled?: boolean; onlyChatId?: string; actorId?: string } = {}) {
  if (!botToken()) return { sent: 0, skipped: "Бот школы не подключён" as const };
  const now = options.now ?? new Date();
  const settings = await getReportSettings();
  const report = await buildReport(kind, now);

  if (options.scheduled) {
    const created = await db.reportRun
      .create({ data: { kind, periodKey: report.periodKey } })
      .then(() => true)
      .catch(() => false);
    if (!created) return { sent: 0, skipped: "Уже отправлена" as const };
  }

  if (options.onlyChatId) {
    const ok = await sendTelegramMessage(options.onlyChatId, report.expert);
    return { sent: ok ? 1 : 0 };
  }

  const people = await db.user.findMany({
    where: { banned: false, telegramChatId: { not: null }, role: { in: settings.managersToo ? ["admin", "manager"] : ["admin"] } },
    select: { role: true, telegramChatId: true },
  });
  let sent = 0;
  for (const person of people) {
    if (await sendTelegramMessage(person.telegramChatId!, person.role === "admin" ? report.expert : report.team)) sent++;
  }
  if (options.scheduled) await db.reportRun.update({ where: { kind_periodKey: { kind, periodKey: report.periodKey } }, data: { sentTo: sent } });
  await logAction({
    userId: options.actorId ?? null,
    action: "report.sent",
    entity: "report",
    details: { kind: kind === "daily" ? "за день" : "за неделю", sent, by: options.scheduled ? "по расписанию" : "вручную" },
  });
  return { sent };
}

/** Пора ли отправлять: проверяется раз в минуту. */
export async function runDueReports(now = new Date()): Promise<void> {
  if (!botToken()) return;
  const settings = await getReportSettings();
  const at = parseTime(settings.dailyTime);
  if (!settings.enabled || at === null) return;
  const minutesNow = Math.floor((now.getTime() - zonedToUtc(dateKey(now), 0).getTime()) / 60_000);
  if (minutesNow < at) return;
  const done = await db.reportRun.findMany({
    where: { periodKey: { in: [reportPeriod("daily", now).periodKey, reportPeriod("weekly", now).periodKey] } },
    select: { kind: true, periodKey: true },
  });
  const sentAlready = (kind: ReportKind) => done.some((r) => r.kind === kind && r.periodKey === reportPeriod(kind, now).periodKey);
  if (!sentAlready("daily")) await sendReport("daily", { now, scheduled: true });
  if (settings.weekly && weekday(now) === 1 && !sentAlready("weekly")) await sendReport("weekly", { now, scheduled: true });
  // Урок 7: по понедельникам — ещё и отчёт о конкурентах и аудитории (если конкуренты добавлены)
  if (settings.weekly && weekday(now) === 1) await runWeeklyMarketReport(dateKey(now));
}

async function runWeeklyMarketReport(today: string): Promise<void> {
  if ((await db.competitor.count()) === 0) return;
  const created = await db.reportRun
    .create({ data: { kind: "market", periodKey: today } })
    .then(() => true)
    .catch(() => false);
  if (!created) return;
  const { sent } = await runMarketReport();
  await db.reportRun.update({ where: { kind_periodKey: { kind: "market", periodKey: today } }, data: { sentTo: sent } });
}

const globalForReports = globalThis as unknown as { reportsStarted?: boolean };

/** Запускается вместе с ботами (src/lib/bots.ts): раз в минуту смотрит, не пора ли прислать сводку. */
export function startReportScheduler(): void {
  if (globalForReports.reportsStarted) return;
  globalForReports.reportsStarted = true;
  setInterval(() => {
    runDueReports().catch((error) => console.error("[сводка]", error instanceof Error ? error.message : error));
  }, 60_000);
}
