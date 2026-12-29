import { describe, expect, it } from "vitest";
import { composeMailingLetter, splitMailingText, uniqueRecipients } from "@/lib/mailing-text";
import { readUnsubscribeToken, unsubscribeToken } from "@/lib/unsubscribe";

// Рассылки из бота школы (модуль автоматизации, урок 2)

describe("текст рассылки", () => {
  it("первая строка — тема, остальное — текст", () => {
    expect(splitMailingText("Старт курса в понедельник\nЖдём вас в 19:00!\nСсылка придёт утром")).toEqual({
      subject: "Старт курса в понедельник",
      body: "Ждём вас в 19:00!\nСсылка придёт утром",
    });
  });

  it("одна строка — и тема, и текст; пустое сообщение не принимается", () => {
    expect(splitMailingText("  Напоминаем про вебинар  ")).toEqual({ subject: "Напоминаем про вебинар", body: "Напоминаем про вебинар" });
    expect(splitMailingText("   \n  ")).toBeNull();
  });

  it("письмо начинается с имени и заканчивается ссылкой «Отписаться»", () => {
    const letter = composeMailingLetter({ name: "Анна Смирнова", body: "Текст", unsubscribeUrl: "https://s.ru/unsubscribe?t=1", schoolName: "Школа" });
    expect(letter.startsWith("Здравствуйте, Анна!")).toBe(true);
    expect(letter).toContain("Отписаться: https://s.ru/unsubscribe?t=1");
  });
});

describe("получатели", () => {
  it("один адрес — одно письмо, отписавшимся не отправляем", () => {
    const list = [
      { email: "Anna@Mail.ru", name: "Анна" },
      { email: "anna@mail.ru", name: "Анна С." },
      { email: "oleg@mail.ru", name: "Олег" },
      { email: "", name: "Без почты" },
    ];
    expect(uniqueRecipients(list, new Set(["oleg@mail.ru"]))).toEqual([{ email: "anna@mail.ru", name: "Анна" }]);
  });

  it("с настоящей почтой учебные адреса из тестовых данных пропускаются", () => {
    const list = [
      { email: "irina@example.com", name: "Ирина" },
      { email: "client-1@test.local", name: "Тест" },
      { email: "me@yandex.ru", name: "Я" },
    ];
    expect(uniqueRecipients(list, new Set(), true).map((r) => r.email)).toEqual(["me@yandex.ru"]);
    expect(uniqueRecipients(list, new Set(), false)).toHaveLength(3);
  });
});

describe("ссылка «Отписаться»", () => {
  it("работает для своего адреса", () => {
    expect(readUnsubscribeToken(unsubscribeToken("Anna@Mail.ru"))).toBe("anna@mail.ru");
  });

  it("подделать нельзя: чужой адрес с той же подписью не принимается", () => {
    const [, signature] = unsubscribeToken("anna@mail.ru").split(".");
    const forged = `${Buffer.from("boss@mail.ru").toString("base64url")}.${signature}`;
    expect(readUnsubscribeToken(forged)).toBeNull();
    expect(readUnsubscribeToken("мусор")).toBeNull();
  });
});
