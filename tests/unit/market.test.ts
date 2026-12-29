import { describe, expect, it } from "vitest";
import { countTopics, findOffers, htmlToText, isPublicUrl, median, priceOnPage, robotsAllows } from "@/lib/market-text";

// Конкуренты и аудитория (модуль автоматизации, урок 7)

describe("страницы конкурентов", () => {
  it("из страницы остаётся только текст", () => {
    const text = htmlToText("<style>.a{}</style><h1>Курс&nbsp;SMM</h1><script>alert(1)</script><p>Цена: 25 000 ₽</p>");
    expect(text).toBe("Курс SMM\nЦена: 25 000 ₽");
  });

  it("уважаем запреты сайта для роботов", () => {
    const robots = "User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nAllow: /private/prices\n";
    expect(robotsAllows(robots, "/courses")).toBe(true);
    expect(robotsAllows(robots, "/private/team")).toBe(false);
    expect(robotsAllows(robots, "/private/prices")).toBe(true);
    expect(robotsAllows("User-agent: *\nDisallow: /", "/courses")).toBe(false);
    expect(robotsAllows("", "/anything")).toBe(true);
  });

  it("не ходим на внутренние адреса сервера", () => {
    expect(isPublicUrl("https://school.ru/courses")).toBe(true);
    expect(isPublicUrl("http://localhost:3000/api")).toBe(false);
    expect(isPublicUrl("http://127.0.0.1/")).toBe(false);
    expect(isPublicUrl("http://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isPublicUrl("http://192.168.1.1/")).toBe(false);
    expect(isPublicUrl("file:///etc/passwd")).toBe(false);
    expect(isPublicUrl("https://user:pass@school.ru/")).toBe(false);
  });

  it("цена в таблице — только если она есть на странице", () => {
    const page = "Тариф Базовый 25 000 ₽\nТариф Про 49900 руб.";
    expect(priceOnPage(25000, page)).toBe(true);
    expect(priceOnPage(49900, page)).toBe(true);
    expect(priceOnPage(30000, page)).toBe(false);
  });

  it("учебный ИИ находит курсы и цены, пустое не додумывает", () => {
    const offers = findOffers("SMM-специалист с нуля\n25 000 ₽\nОнлайн, 8 недель, проверка домашних заданий куратором\nДизайн — 39 900 руб.");
    expect(offers).toHaveLength(2);
    expect(offers[0]).toMatchObject({ course: "SMM-специалист с нуля", price: 25000, format: "онлайн", duration: "8 недель", feedback: "есть" });
    expect(offers[1]).toMatchObject({ course: "Дизайн", price: 39900, includes: "" });
  });
});

describe("аудитория", () => {
  it("вопросы раскладываются по темам", () => {
    const topics = countTopics(["Сколько стоит курс?", "Есть рассрочка?", "Подойдёт новичку?", "Будет сертификат?", "А скидка есть?"]);
    expect(topics[0]).toEqual({ topic: "Цена, скидки, рассрочка", count: 3 });
    expect(topics.map((t) => t.topic)).toContain("Сертификат");
  });
  it("медиана цен", () => {
    expect(median([10, 30, 20])).toBe(20);
    expect(median([10, 20, 30, 1000])).toBe(25);
    expect(median([])).toBeNull();
  });
});
