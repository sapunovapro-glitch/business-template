import "server-only";
import { db } from "@/lib/db";
import { buildSlots, dateKey, type Slot } from "@/lib/schedule";

// Онлайн-запись (урок 5): свободное время по данным из базы.

export const BOOKING_DAYS_AHEAD = 14;

/** Свободные окна для вида консультации на ближайшие две недели. */
export async function getAvailableSlots(durationMinutes: number, options?: { excludeBookingId?: string }): Promise<Slot[]> {
  const now = new Date();
  const until = new Date(now.getTime() + (BOOKING_DAYS_AHEAD + 1) * 24 * 60 * 60_000);

  const [workingHours, daysOff, busy] = await Promise.all([
    db.workingHours.findMany(),
    db.dayOff.findMany({ where: { date: { gte: new Date(now.getTime() - 24 * 60 * 60_000), lte: until } } }),
    db.booking.findMany({
      where: {
        status: "active",
        startsAt: { lt: until },
        endsAt: { gt: now },
        ...(options?.excludeBookingId && { id: { not: options.excludeBookingId } }),
      },
      select: { startsAt: true, endsAt: true },
    }),
  ]);

  return buildSlots({
    now,
    days: BOOKING_DAYS_AHEAD,
    durationMinutes,
    workingHours,
    // Дата выходного хранится как день без времени — берём её как есть
    daysOff: new Set(daysOff.map((d) => d.date.toISOString().slice(0, 10))),
    busy,
  });
}

/** Окна, сгруппированные по дням: { "2026-12-08": [...] } */
export function groupByDay(slots: Slot[]): Map<string, Slot[]> {
  const days = new Map<string, Slot[]>();
  for (const slot of slots) {
    const key = dateKey(slot.start);
    days.set(key, [...(days.get(key) ?? []), slot]);
  }
  return days;
}

/** База отказала из-за накладки по времени (правило booking_no_overlap). */
export function isOverlapError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.message} ${JSON.stringify(error)}` : String(error);
  return text.includes("booking_no_overlap") || text.includes("23P01");
}
