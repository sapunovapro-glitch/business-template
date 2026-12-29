import { describe, expect, it } from "vitest";
import { maskContacts } from "@/lib/ai/mask";

// ИИ в боте школы (модуль автоматизации, урок 3): контакты людей в нейросеть не уходят

describe("контакты прячутся перед отправкой в нейросеть", () => {
  it("почта, телефон и ник в Telegram заменяются метками", () => {
    const text = "Перезвоните мне: +7 (900) 123-45-67 или anna.smirnova@mail.ru, ещё можно @anna_smm и t.me/anna_smm";
    const masked = maskContacts(text);
    expect(masked).not.toMatch(/900|mail\.ru|anna_smm/);
    expect(masked).toContain("[телефон]");
    expect(masked).toContain("[почта]");
    expect(masked).toContain("[контакт]");
  });

  it("обычный текст и цены не трогаются", () => {
    expect(maskContacts("Курс стоит 15 000 ₽, старт 12 января")).toBe("Курс стоит 15 000 ₽, старт 12 января");
  });
});
