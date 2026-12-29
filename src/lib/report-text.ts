// Утренняя сводка (модуль автоматизации, урок 6): показатели, текст сводки и простые выводы.
// Только вычисления, без базы — поэтому их легко проверить тестами.

export const REPORT_METRICS = {
  leads: "Новые заявки",
  payments: "Оплаты",
  revenue: "Выручка",
  conversion: "Заявки → оплаты",
  students: "Новые ученики",
  questions: "Вопросы в поддержку",
} as const;

export type ReportMetric = keyof typeof REPORT_METRICS;

// Про деньги — только эксперту, кураторам эти строки не показываем
export const MONEY_METRICS: ReportMetric[] = ["payments", "revenue"];

export function isReportMetric(value: unknown): value is ReportMetric {
  return typeof value === "string" && value in REPORT_METRICS;
}

export type ReportFigures = {
  leads: number;
  leadsPaid: number;
  payments: number;
  revenue: number;
  students: number;
  questions: number;
  questionsOpen: number;
};

export type ReportKind = "daily" | "weekly";

/** «09:00» → 540 минут. Неверное время → null. */
export function parseTime(value: string): number | null {
  const match = value.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Дата на n дней раньше: «2027-01-11», 1 → «2027-01-10». */
export function shiftDateKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
}

const money = (n: number) => `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(n)} ₽`;
const percentOf = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

function delta(current: number, previous: number | undefined): string {
  if (previous === undefined) return "";
  if (previous === 0) return current > 0 ? " (было 0)" : "";
  const p = Math.round(((current - previous) / previous) * 100);
  return p === 0 ? " (без изменений)" : ` (${p > 0 ? "+" : ""}${p}%)`;
}

/** Строки с цифрами. previous — прошлая неделя, для недельного отчёта. */
export function reportLines(f: ReportFigures, metrics: ReportMetric[], withMoney: boolean, previous?: ReportFigures): string[] {
  const lines: string[] = [];
  for (const metric of Object.keys(REPORT_METRICS) as ReportMetric[]) {
    if (!metrics.includes(metric)) continue;
    if (!withMoney && MONEY_METRICS.includes(metric)) continue;
    const label = REPORT_METRICS[metric];
    if (metric === "leads") lines.push(`${label}: ${f.leads}${delta(f.leads, previous?.leads)}`);
    if (metric === "payments") lines.push(`${label}: ${f.payments}${delta(f.payments, previous?.payments)}`);
    if (metric === "revenue") lines.push(`${label}: ${money(f.revenue)}${delta(f.revenue, previous?.revenue)}`);
    if (metric === "conversion") lines.push(`${label}: ${percentOf(f.leadsPaid, f.leads)}% (${f.leadsPaid} из ${f.leads})`);
    if (metric === "students") lines.push(`${label}: ${f.students}${delta(f.students, previous?.students)}`);
    if (metric === "questions") lines.push(`${label}: ${f.questions}, ждут куратора: ${f.questionsOpen}`);
  }
  return lines;
}

/**
 * Выводы без нейросети (учебный ИИ и запасной вариант, если нейросеть недоступна).
 * Только то, что видно из цифр, — ничего не придумываем.
 */
export function simpleConclusions(f: ReportFigures, previous?: ReportFigures): string[] {
  const out: string[] = [];
  if (f.leads === 0) out.push("Новых заявок не было — стоит напомнить о себе: пост, рассылка или эфир.");
  else if (f.leadsPaid === 0) out.push(`Заявок ${f.leads}, но ни одна не дошла до оплаты — проверьте, всем ли ответили.`);
  if (previous && previous.revenue > 0 && f.revenue < previous.revenue * 0.8) out.push("Выручка заметно ниже прошлой недели.");
  if (previous && previous.revenue > 0 && f.revenue > previous.revenue * 1.2) out.push("Выручка заметно выше прошлой недели — посмотрите, что сработало.");
  if (f.questionsOpen > 0) out.push(`${f.questionsOpen} вопрос(ов) учеников ждут куратора.`);
  if (out.length === 0) out.push("Всё ровно, тревожных сигналов нет.");
  return out.slice(0, 3);
}

/** Текст сводки целиком. */
export function reportText(options: {
  kind: ReportKind;
  periodLabel: string;
  lines: string[];
  conclusions: string[];
  dashboardUrl: string;
}): string {
  const title = options.kind === "weekly" ? `Отчёт за неделю ${options.periodLabel}` : `Сводка за ${options.periodLabel}`;
  return [
    title,
    "",
    ...options.lines,
    ...(options.conclusions.length ? ["", "Выводы:", ...options.conclusions.map((c) => `• ${c}`)] : []),
    "",
    `Подробнее — на дашборде: ${options.dashboardUrl}`,
  ].join("\n");
}
