import { describe, expect, it } from "vitest";
import { buildSlots, dateKey, timeToMinute, weekday, zonedToUtc } from "@/lib/schedule";

// Расчёт свободного времени для онлайн-записи (урок 5).
const TZ = "Europe/Moscow"; // UTC+3, без перехода на летнее время

describe("время школы", () => {
  it("10:00 по Москве — это 07:00 UTC", () => {
    expect(zonedToUtc("2026-12-08", 600, TZ).toISOString()).toBe("2026-12-08T07:00:00.000Z");
  });

  it("день и день недели считаются по времени школы", () => {
    // 22:30 UTC 7 декабря — это уже 8 декабря в Москве, вторник
    const date = new Date("2026-12-07T22:30:00Z");
    expect(dateKey(date, TZ)).toBe("2026-12-08");
    expect(weekday(date, TZ)).toBe(2);
  });

  it("время из формы разбирается и проверяется", () => {
    expect(timeToMinute("10:30")).toBe(630);
    expect(timeToMinute("9:00")).toBe(540);
    expect(timeToMinute("25:00")).toBeNull();
    expect(timeToMinute("abc")).toBeNull();
  });
});

describe("свободные окна", () => {
  // Понедельник 7 декабря 2026, 08:00 по Москве
  const now = new Date("2026-12-07T05:00:00Z");
  const workingHours = [{ weekday: 1, startMinute: 600, endMinute: 720 }]; // пн 10:00–12:00

  it("окна только в рабочие часы и с шагом 30 минут", () => {
    const slots = buildSlots({ now, days: 1, durationMinutes: 60, workingHours, daysOff: new Set(), busy: [], tz: TZ });
    expect(slots.map((s) => s.start.toISOString())).toEqual([
      "2026-12-07T07:00:00.000Z", // 10:00
      "2026-12-07T07:30:00.000Z", // 10:30
      "2026-12-07T08:00:00.000Z", // 11:00 — последнее, чтобы закончить к 12:00
    ]);
  });

  it("занятое время не предлагается — накладки невозможны", () => {
    const busy = [{ startsAt: new Date("2026-12-07T07:30:00Z"), endsAt: new Date("2026-12-07T08:30:00Z") }];
    const slots = buildSlots({ now, days: 1, durationMinutes: 60, workingHours, daysOff: new Set(), busy, tz: TZ });
    expect(slots).toHaveLength(0);
  });

  it("в выходной окон нет", () => {
    const slots = buildSlots({
      now,
      days: 1,
      durationMinutes: 60,
      workingHours,
      daysOff: new Set(["2026-12-07"]),
      busy: [],
      tz: TZ,
    });
    expect(slots).toHaveLength(0);
  });

  it("на прошедшее и ближайший час записаться нельзя", () => {
    const late = new Date("2026-12-07T07:10:00Z"); // 10:10 по Москве
    const slots = buildSlots({ now: late, days: 1, durationMinutes: 30, workingHours, daysOff: new Set(), busy: [], tz: TZ });
    expect(slots[0].start.toISOString()).toBe("2026-12-07T08:30:00.000Z"); // 11:30
  });
});
