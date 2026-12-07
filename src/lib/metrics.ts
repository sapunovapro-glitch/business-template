// Показатели для дашборда (урок 8). Только вычисления — их легко проверить тестами.

export const PERIODS = {
  week: { label: "Неделя", days: 7, bucket: "day" },
  month: { label: "Месяц", days: 30, bucket: "day" },
  year: { label: "Год", days: 365, bucket: "month" },
} as const;

export type Period = keyof typeof PERIODS;

export function parsePeriod(value: string | undefined): Period {
  return value && value in PERIODS ? (value as Period) : "month";
}

/** Начало текущего и прошлого периода: «месяц» — последние 30 дней и 30 дней до них. */
export function periodRange(period: Period, now: Date) {
  const ms = PERIODS[period].days * 24 * 60 * 60_000;
  return { start: new Date(now.getTime() - ms), previousStart: new Date(now.getTime() - 2 * ms) };
}

/** Средний чек: выручка / число оплат. Нет оплат — 0, а не ошибка деления на ноль. */
export function averageCheck(revenue: number, payments: number): number {
  return payments > 0 ? Math.round((revenue / payments) * 100) / 100 : 0;
}

/** Доля в процентах, округлённая до целого: 3 из 12 → 25. */
export function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/** Изменение к прошлому периоду в процентах: было 100, стало 150 → +50. Было 0 → null (сравнивать не с чем). */
export function change(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/**
 * Ряд для графика без пропусков: дни (или месяцы), где ничего не было, получают 0.
 * keys — подписи по порядку («2026-12-01» или «2026-12»), rows — что вернула база.
 */
export function fillSeries(keys: string[], rows: { key: string; value: number }[]): { key: string; value: number }[] {
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  return keys.map((key) => ({ key, value: byKey.get(key) ?? 0 }));
}
