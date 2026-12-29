import { describe, expect, it } from "vitest";
import { maskContacts } from "@/lib/ai/mask";
import { unknownCourse } from "@/lib/mailing-text";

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

describe("учебный ИИ не выдумывает курсы", () => {
  const titles = ["SMM с нуля", "Дизайн в Figma", "Таргетированная реклама"];
  it("курс, которого нет в каталоге, распознаётся", () => {
    expect(unknownCourse("Расскажи ученикам курса по японскому языку про новый урок", titles)).toBe("по японскому языку");
    expect(unknownCourse("Напомни ученикам курса «Python» про домашку", titles)).toBe("Python");
  });
  it("существующий курс и обычная просьба — не мешают", () => {
    expect(unknownCourse("Расскажи ученикам курса по таргетированной рекламе про эфир", titles)).toBeNull();
    expect(unknownCourse("Напомни про старт курса в понедельник тем, кто не оплатил", titles)).toBeNull();
  });
});
