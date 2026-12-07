import { describe, expect, it } from "vitest";
import { averageCheck, change, fillSeries, parsePeriod, percent, periodRange } from "@/lib/metrics";

// Показатели дашборда (урок 8): цифры должны совпадать с ручным подсчётом.

describe("показатели", () => {
  it("средний чек = выручка / число оплат, без оплат — 0", () => {
    expect(averageCheck(45000, 3)).toBe(15000);
    expect(averageCheck(10000, 3)).toBe(3333.33);
    expect(averageCheck(0, 0)).toBe(0);
  });

  it("доля заявок, ставших оплатой", () => {
    expect(percent(3, 12)).toBe(25);
    expect(percent(0, 0)).toBe(0);
  });

  it("изменение к прошлому периоду", () => {
    expect(change(150, 100)).toBe(50);
    expect(change(50, 100)).toBe(-50);
    expect(change(100, 0)).toBeNull();
  });

  it("период по умолчанию — месяц, неизвестный тоже месяц", () => {
    expect(parsePeriod("week")).toBe("week");
    expect(parsePeriod("decade")).toBe("month");
    expect(parsePeriod(undefined)).toBe("month");
    const now = new Date("2026-12-31T00:00:00Z");
    expect(periodRange("week", now).start.toISOString()).toBe("2026-12-24T00:00:00.000Z");
  });

  it("дни без продаж на графике — нули, а не пропуски", () => {
    expect(fillSeries(["01", "02", "03"], [{ key: "02", value: 5 }])).toEqual([
      { key: "01", value: 0 },
      { key: "02", value: 5 },
      { key: "03", value: 0 },
    ]);
  });
});
