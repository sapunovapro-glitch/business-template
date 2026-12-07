// Расчёт свободного времени для онлайн-записи (урок 5).
// Только вычисления, без базы — поэтому их легко проверить тестами.
// Время в базе хранится в UTC, а рабочие часы эксперта — в часовом поясе школы (TIME_ZONE).

export const SCHOOL_TIME_ZONE = process.env.TIME_ZONE || "Europe/Moscow";

export type WorkingInterval = { weekday: number; startMinute: number; endMinute: number };
export type Busy = { startsAt: Date; endsAt: Date };
export type Slot = { start: Date; end: Date };

const partsFormat = (tz: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  });

function zonedParts(date: Date, tz: string) {
  const parts = Object.fromEntries(partsFormat(tz).formatToParts(date).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday) + 1,
  };
}

/** Дата в часовом поясе школы в виде «2026-12-07». */
export function dateKey(date: Date, tz = SCHOOL_TIME_ZONE): string {
  const p = zonedParts(date, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** День недели в часовом поясе школы: 1 — понедельник … 7 — воскресенье. */
export function weekday(date: Date, tz = SCHOOL_TIME_ZONE): number {
  return zonedParts(date, tz).weekday;
}

/** «2026-12-07» + 600 минут (10:00 по времени школы) → момент времени в UTC. */
export function zonedToUtc(key: string, minuteOfDay: number, tz = SCHOOL_TIME_ZONE): Date {
  const [y, m, d] = key.split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, Math.floor(minuteOfDay / 60), minuteOfDay % 60));
  // Узнаём, сколько показывают часы школы в этот момент, и поправляем на разницу
  const shown = zonedParts(guess, tz);
  const shownUtc = Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute, shown.second);
  return new Date(guess.getTime() - (shownUtc - guess.getTime()));
}

/** Следующая дата: «2026-12-07» → «2026-12-08». */
export function nextDateKey(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return next.toISOString().slice(0, 10);
}

export function overlaps(a: Busy, b: Busy): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

/**
 * Свободные окна на ближайшие дни.
 * - только в рабочие часы и не в выходные;
 * - не раньше чем через minNoticeMinutes от текущего момента;
 * - без пересечения с уже занятым временем.
 */
export function buildSlots(options: {
  now: Date;
  days: number;
  durationMinutes: number;
  workingHours: WorkingInterval[];
  daysOff: Set<string>;
  busy: Busy[];
  stepMinutes?: number;
  minNoticeMinutes?: number;
  tz?: string;
}): Slot[] {
  const { now, days, durationMinutes, workingHours, daysOff, busy } = options;
  const step = options.stepMinutes ?? 30;
  const earliest = new Date(now.getTime() + (options.minNoticeMinutes ?? 60) * 60_000);
  const tz = options.tz ?? SCHOOL_TIME_ZONE;
  const slots: Slot[] = [];

  let key = dateKey(now, tz);
  for (let i = 0; i < days; i++, key = nextDateKey(key)) {
    if (daysOff.has(key)) continue;
    const day = weekday(zonedToUtc(key, 12 * 60, tz), tz);
    for (const interval of workingHours.filter((w) => w.weekday === day)) {
      for (let minute = interval.startMinute; minute + durationMinutes <= interval.endMinute; minute += step) {
        const start = zonedToUtc(key, minute, tz);
        const end = new Date(start.getTime() + durationMinutes * 60_000);
        if (start < earliest) continue;
        if (busy.some((b) => overlaps(b, { startsAt: start, endsAt: end }))) continue;
        slots.push({ start, end });
      }
    }
  }
  return slots.sort((a, b) => a.start.getTime() - b.start.getTime());
}

export const WEEKDAY_LABELS = ["", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];

export function minuteToTime(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

/** «10:30» → 630. Неверная строка → null. */
export function timeToMinute(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 24 || m > 59 || (h === 24 && m > 0)) return null;
  return h * 60 + m;
}
