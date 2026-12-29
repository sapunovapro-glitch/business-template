import { describe, expect, it } from "vitest";
import { parseTime, reportLines, reportText, shiftDateKey, simpleConclusions, type ReportFigures } from "@/lib/report-text";

// Утренняя сводка (модуль автоматизации, урок 6)

const day: ReportFigures = { leads: 4, leadsPaid: 1, payments: 2, revenue: 30000, students: 1, questions: 3, questionsOpen: 1 };

describe("сводка", () => {
  it("время и даты", () => {
    expect(parseTime("09:00")).toBe(540);
    expect(parseTime("9:00")).toBeNull();
    expect(parseTime("25:00")).toBeNull();
    expect(shiftDateKey("2027-01-01", 1)).toBe("2026-12-31");
    expect(shiftDateKey("2027-03-01", 7)).toBe("2027-02-22");
  });

  it("эксперт видит деньги, куратор — нет", () => {
    const all = ["leads", "payments", "revenue", "conversion", "questions"] as const;
    const expert = reportLines(day, [...all], true).join("\n");
    const curator = reportLines(day, [...all], false).join("\n");
    expect(expert).toContain("Выручка: 30");
    expect(expert).toContain("Заявки → оплаты: 25% (1 из 4)");
    expect(curator).not.toMatch(/Выручка|Оплаты:/);
    expect(curator).toContain("ждут куратора: 1");
  });

  it("недельный отчёт сравнивает с прошлой неделей", () => {
    const previous = { ...day, leads: 2, revenue: 60000 };
    const lines = reportLines(day, ["leads", "revenue"], true, previous);
    expect(lines[0]).toContain("+100%");
    expect(lines[1]).toContain("-50%");
    expect(simpleConclusions(day, previous).join(" ")).toContain("ниже прошлой недели");
  });

  it("выводы без нейросети — только из цифр", () => {
    expect(simpleConclusions({ ...day, leads: 0, leadsPaid: 0, questionsOpen: 0 })[0]).toContain("Новых заявок не было");
    const text = reportText({ kind: "daily", periodLabel: "10 января", lines: ["Новые заявки: 4"], conclusions: ["Всё ровно"], dashboardUrl: "https://x/dashboard" });
    expect(text.startsWith("Сводка за 10 января")).toBe(true);
    expect(text).toContain("• Всё ровно");
  });
});
