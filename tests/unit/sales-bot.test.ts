import { describe, expect, it } from "vitest";
import { bestKnowledge, detectSalesIntent, findEmail, matchCourse, reminderDue } from "@/lib/sales-text";
import { composeTelegramMailing } from "@/lib/mailing-text";

// Бот продаж (модуль автоматизации, урок 4)

const courses = [{ title: "SMM с нуля" }, { title: "Дизайн в Figma" }, { title: "Таргетированная реклама" }];

describe("учебный ИИ понимает, чего хочет человек", () => {
  it("просьба о человеке, скидке или возврате — к эксперту", () => {
    expect(detectSalesIntent("Можно поговорить с живым человеком?")).toBe("expert");
    expect(detectSalesIntent("А скидка есть?")).toBe("expert");
    expect(detectSalesIntent("Хочу вернуть деньги, верните деньги")).toBe("expert");
  });
  it("купить и цена различаются", () => {
    expect(detectSalesIntent("Беру! Как оплатить?")).toBe("buy");
    expect(detectSalesIntent("Сколько стоит обучение?")).toBe("price");
    expect(detectSalesIntent("Привет")).toBe("other");
  });
  it("находит курс по слову из названия, даже в другом падеже", () => {
    expect(matchCourse("хочу на фигму, дизайн интересен", courses)?.title).toBe("Дизайн в Figma");
    expect(matchCourse("а таргетированной рекламе учите?", courses)?.title).toBe("Таргетированная реклама");
    expect(matchCourse("какая погода", courses)).toBeNull();
  });
  it("находит почту в сообщении", () => {
    expect(findEmail("моя почта Olga.S@Mail.ru, спасибо")).toBe("olga.s@mail.ru");
    expect(findEmail("почты нет")).toBeNull();
  });
  it("отвечает из базы знаний только при совпадении с вопросом", () => {
    const entries = [
      { title: "Возврат денег", content: "В течение 14 дней" },
      { title: "Во сколько занятия", content: "По понедельникам в 19:00" },
    ];
    expect(bestKnowledge("Во сколько проходят занятия?", entries)?.title).toBe("Во сколько занятия");
    expect(bestKnowledge("Какой у вас кот?", entries)).toBeNull();
  });
});

describe("напоминание об оплате", () => {
  const day = 24;
  const now = new Date("2027-01-10T12:00:00Z");
  const linkAt = new Date("2027-01-09T10:00:00Z");
  it("через сутки и днём — пора", () => {
    expect(reminderDue({ paymentLinkAt: linkAt, remindedAt: null }, now, day, 15)).toBe(true);
  });
  it("ночью, второй раз или слишком рано — нет", () => {
    expect(reminderDue({ paymentLinkAt: linkAt, remindedAt: null }, now, day, 3)).toBe(false);
    expect(reminderDue({ paymentLinkAt: linkAt, remindedAt: now }, now, day, 15)).toBe(false);
    expect(reminderDue({ paymentLinkAt: new Date("2027-01-10T08:00:00Z"), remindedAt: null }, now, day, 15)).toBe(false);
  });
});

it("рассылка в Telegram — с обращением и командой отписки", () => {
  const text = composeTelegramMailing({ name: "Ольга Смирнова", subject: "Новый урок", body: "Уже в кабинете" });
  expect(text.startsWith("Ольга, здравствуйте!")).toBe(true);
  expect(text).toContain("/stop");
});
