import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

// Хранение загруженных файлов на диске сервера (папка UPLOAD_DIR).
// В Docker эта папка подключена как отдельный том и входит в резервную копию.
// Файлы лежат под случайными именами — по имени нельзя угадать чужой файл.

function uploadDir(): string {
  return path.resolve(process.env.UPLOAD_DIR || "./uploads");
}

function resolveKey(storageKey: string): string {
  // Защита от путей вида ../../etc/passwd
  if (!/^[a-f0-9-]{36}\.[a-z0-9]{1,5}$/.test(storageKey)) {
    throw new Error("Недопустимое имя файла");
  }
  return path.join(uploadDir(), storageKey);
}

export async function saveFile(data: Buffer, extension: string): Promise<string> {
  const storageKey = `${randomUUID()}.${extension}`;
  await mkdir(uploadDir(), { recursive: true });
  await writeFile(resolveKey(storageKey), data, { flag: "wx" });
  return storageKey;
}

export async function readStoredFile(storageKey: string): Promise<Buffer> {
  return readFile(resolveKey(storageKey));
}

export async function deleteStoredFile(storageKey: string): Promise<void> {
  await rm(resolveKey(storageKey), { force: true });
}
