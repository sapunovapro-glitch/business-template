import { describe, expect, it } from "vitest";
import { canAccessFile, checkUpload, safeFileName } from "@/lib/files";

describe("загрузка файлов", () => {
  it("принимает разрешённые типы", () => {
    expect(checkUpload({ name: "a.pdf", type: "application/pdf", size: 1000 })).toEqual({ ok: true, extension: "pdf" });
  });

  it("отклоняет пустые, слишком большие и запрещённые файлы", () => {
    expect(checkUpload({ name: "a.pdf", type: "application/pdf", size: 0 }).ok).toBe(false);
    expect(checkUpload({ name: "a.pdf", type: "application/pdf", size: 50 * 1024 * 1024 }).ok).toBe(false);
    expect(checkUpload({ name: "a.html", type: "text/html", size: 10 }).ok).toBe(false);
    expect(checkUpload({ name: "a.exe", type: "application/x-msdownload", size: 10 }).ok).toBe(false);
  });
});

describe("доступ к файлам", () => {
  const file = { ownerId: "user-1" };

  it("владелец файла имеет доступ", () => {
    expect(canAccessFile({ id: "user-1", role: "client" }, file)).toBe(true);
  });

  it("другой клиент или менеджер — нет", () => {
    expect(canAccessFile({ id: "user-2", role: "client" }, file)).toBe(false);
    expect(canAccessFile({ id: "user-3", role: "manager" }, file)).toBe(false);
  });

  it("владелец сервиса видит все файлы", () => {
    expect(canAccessFile({ id: "admin", role: "admin" }, file)).toBe(true);
  });
});

describe("имя файла при скачивании", () => {
  it("убирает символы, ломающие заголовок", () => {
    expect(safeFileName('a"b\r\nc/d.txt')).toBe("a_b__c_d.txt");
    expect(safeFileName("   ")).toBe("file");
  });
});
