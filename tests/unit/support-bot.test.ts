import { describe, expect, it } from "vitest";
import { detectSupportIntent } from "@/lib/support-text";

// Бот поддержки (модуль автоматизации, урок 5): возвраты и жалобы — всегда людям

describe("учебный ИИ поддержки понимает, о чём вопрос", () => {
  it("возврат и жалоба распознаются раньше всего остального", () => {
    expect(detectSupportIntent("Хочу вернуть деньги за курс")).toBe("refund");
    expect(detectSupportIntent("Верните оплату, курс не подошёл")).toBe("refund");
    expect(detectSupportIntent("Я недовольна уроком, это обман")).toBe("complaint");
  });
  it("вопросы про свои курсы, записи и оплаты", () => {
    expect(detectSupportIntent("Сколько уроков мне осталось?")).toBe("courses");
    expect(detectSupportIntent("Когда моя консультация?")).toBe("booking");
    expect(detectSupportIntent("Прошла ли оплата?")).toBe("payments");
    expect(detectSupportIntent("Как сделать домашку?")).toBe("other");
  });
});
