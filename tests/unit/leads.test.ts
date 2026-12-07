import { describe, expect, it } from "vitest";
import { csvCell, formatPhone, normalizePhone, parseCsv, rowsToLeads } from "@/lib/leads";

// Учёт заявок (урок 7): телефоны, разбор CSV из Excel, защита выгрузки.

describe("телефоны", () => {
  it("приводятся к одному виду — по нему ищем дубли", () => {
    expect(normalizePhone("8 (900) 123-45-67")).toBe("79001234567");
    expect(normalizePhone("+7 900 123 45 67")).toBe("79001234567");
    expect(normalizePhone("9001234567")).toBe("79001234567");
    expect(normalizePhone("123")).toBeNull();
    expect(formatPhone("79001234567")).toBe("+7 900 123-45-67");
  });
});

describe("CSV из Excel", () => {
  it("разбирает «;», кавычки и переносы строк в ячейке", () => {
    const text = '﻿Имя;Телефон;Комментарий\r\nАнна;8 900 123-45-67;"Перезвонить; после ""вебинара"""\r\nОлег;+79001112233;"две\nстроки"\r\n';
    expect(parseCsv(text)).toEqual([
      ["Имя", "Телефон", "Комментарий"],
      ["Анна", "8 900 123-45-67", 'Перезвонить; после "вебинара"'],
      ["Олег", "+79001112233", "две\nстроки"],
    ]);
  });

  it("превращает строки в заявки и сообщает об ошибках с номером строки", () => {
    const rows = parseCsv("Имя,Телефон,Источник,Статус\nАнна,89001234567,Вебинар,Консультация\n,89001112233,,\nОлег,12,,");
    const { leads, errors } = rowsToLeads(rows);
    expect(leads).toEqual([
      { name: "Анна", phone: "79001234567", email: "", source: "webinar", status: "consultation", comment: "" },
    ]);
    expect(errors).toEqual(["Строка 3: нет имени", "Строка 4: неверный телефон"]);
  });

  it("без столбцов «Имя» и «Телефон» не загружает", () => {
    expect(rowsToLeads([["ФИО клиента", "Сумма"]]).errors[0]).toContain("Имя");
  });

  it("при выгрузке ячейки с формулами обезвреживаются", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("\"'=HYPERLINK(1)\"");
    expect(csvCell('Анна "А"')).toBe('"Анна ""А"""');
  });
});
