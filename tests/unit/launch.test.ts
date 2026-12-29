import { describe, expect, it } from "vitest";
import { launchChecks, launchSummary } from "@/lib/launch";

// Проверка перед запуском (урок 10)

const readyOperator = { name: "ИП Иванова А. С.", inn: "770000000000", ogrn: "300000000000000", address: "", email: "a@school.ru", phone: "+7 900 000-00-00" };
const readyEnv = {
  BETTER_AUTH_URL: "https://school.ru",
  BETTER_AUTH_SECRET: "x".repeat(44),
  PAYMENT_PROVIDER: "tbank",
  TBANK_TERMINAL_KEY: "1700000000000",
  TBANK_PASSWORD: "secret",
  TELEGRAM_BOT_TOKEN: "t",
  TELEGRAM_CHAT_ID: "1",
  SMTP_HOST: "smtp.yandex.ru",
  SMTP_USER: "school@yandex.ru",
  SMTP_PASSWORD: "app-password",
  ANTHROPIC_API_KEY: "key",
  TG_SALES_BOT_TOKEN: "456:SALES",
  TG_SUPPORT_BOT_TOKEN: "789:SUPPORT",
};

describe("проверка перед запуском", () => {
  it("всё готово — зелёный свет", () => {
    const checks = launchChecks({ env: readyEnv, operator: readyOperator, demoUsers: 0, demoCourses: 0, publishedCourses: 3 });
    expect(launchSummary(checks)).toBe("ok");
  });

  it("учебная касса, localhost и тестовые данные — не готово", () => {
    const checks = launchChecks({
      env: { BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "замените-на-случайную-строку-минимум-32-символа", DEMO_DATA: "true" },
      operator: { ...readyOperator, inn: "" },
      demoUsers: 3,
      demoCourses: 4,
      publishedCourses: 3,
    });
    const bad = checks.filter((c) => c.status === "bad").map((c) => c.id);
    expect(bad).toEqual(["https", "secret", "demo", "payments", "operator"]);
    expect(checks.find((c) => c.id === "operator")?.hint).toContain("ИНН");
    expect(launchSummary(checks)).toBe("bad");
  });

  it("тестовый терминал банка — предупреждение, без Telegram — тоже", () => {
    const checks = launchChecks({
      env: { ...readyEnv, TBANK_TERMINAL_KEY: "1700000000000DEMO", TELEGRAM_BOT_TOKEN: "" },
      operator: readyOperator,
      demoUsers: 0,
      demoCourses: 0,
      publishedCourses: 1,
    });
    expect(checks.find((c) => c.id === "payments")?.status).toBe("warn");
    expect(launchSummary(checks)).toBe("warn");
  });

  it("бот школы работает без TELEGRAM_CHAT_ID, без почты — предупреждение (модуль автоматизации)", () => {
    const checks = launchChecks({
      env: { ...readyEnv, TELEGRAM_CHAT_ID: "", SMTP_HOST: "" },
      operator: readyOperator,
      demoUsers: 0,
      demoCourses: 0,
      publishedCourses: 1,
    });
    expect(checks.find((c) => c.id === "telegram")?.status).toBe("ok");
    expect(checks.find((c) => c.id === "mail")?.status).toBe("warn");
  });
});
