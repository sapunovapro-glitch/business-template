import { describe, expect, it, beforeAll } from "vitest";
import { tbankToken } from "@/lib/payments/tbank";
import { demoProvider, demoSignature } from "@/lib/payments/demo";

// Проверки модуля оплаты: подписи Т-Банка и учебной кассы.

describe("подпись Т-Банка", () => {
  // Значения отсортированы по названию полей и склеены: "19200Подарочная…21090usaf8fw8fsw21gTinkoffBankTest".
  // Ожидаемая подпись посчитана отдельно (sha256 этой строки). Окончательная проверка — на тестовом терминале банка.
  it("считается по правилу Т-Банка: значения по алфавиту названий + пароль, SHA-256", () => {
    const token = tbankToken(
      { TerminalKey: "TinkoffBankTest", Amount: "19200", OrderId: "21090", Description: "Подарочная карта на 1000 рублей" },
      "usaf8fw8fsw21g",
    );
    expect(token).toBe("44a2c8230d1154e7e67c36eceb381690a6c5ee4e969353d79e319fceca64285f");
  });

  it("не учитывает вложенные объекты (чек) и сам Token", () => {
    const base = { TerminalKey: "T", Amount: 100, OrderId: "1" };
    const withExtras = { ...base, Receipt: { Email: "a@b.ru" }, Token: "любой" };
    expect(tbankToken(withExtras, "p")).toBe(tbankToken(base, "p"));
  });

  it("булевы значения учитываются как true/false", () => {
    expect(tbankToken({ Success: true }, "p")).not.toBe(tbankToken({ Success: false }, "p"));
  });
});

describe("учебная касса", () => {
  beforeAll(() => {
    process.env.BETTER_AUTH_SECRET ||= "test-secret-test-secret-test-secret";
  });

  it("принимает уведомление с верной подписью", () => {
    const n = demoProvider.parseNotification({
      orderId: "o1",
      amountKopecks: 1500000,
      status: "paid",
      signature: demoSignature("o1", 1500000, "paid"),
    });
    expect(n).toEqual({ orderId: "o1", paymentId: "demo-o1", amountKopecks: 1500000, status: "paid" });
  });

  it("отклоняет подделку: другая сумма или неверная подпись", () => {
    const signature = demoSignature("o1", 1500000, "paid");
    expect(demoProvider.parseNotification({ orderId: "o1", amountKopecks: 100, status: "paid", signature })).toBeNull();
    expect(demoProvider.parseNotification({ orderId: "o1", amountKopecks: 1500000, status: "paid", signature: "x" })).toBeNull();
    expect(demoProvider.parseNotification(null)).toBeNull();
  });
});
