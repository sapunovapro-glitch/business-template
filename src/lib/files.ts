import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_SIZE } from "@/lib/config";
import { can } from "@/lib/roles";

// Правила для файлов, без обращения к базе — их легко проверить тестами.

export type FileCheck = { ok: true; extension: string } | { ok: false; error: string };

export function checkUpload(file: { name: string; type: string; size: number }): FileCheck {
  if (file.size === 0) return { ok: false, error: "Файл пустой" };
  if (file.size > MAX_UPLOAD_SIZE) {
    return { ok: false, error: `Файл больше ${Math.round(MAX_UPLOAD_SIZE / 1024 / 1024)} МБ` };
  }
  const extension = ALLOWED_UPLOAD_TYPES[file.type];
  if (!extension) return { ok: false, error: "Такой тип файла загружать нельзя" };
  return { ok: true, extension };
}

/** Видеть и скачивать файл может владелец файла или тот, у кого есть право видеть все файлы */
export function canAccessFile(user: { id: string; role: string }, file: { ownerId: string }): boolean {
  return file.ownerId === user.id || can(user.role, "files.view_all");
}

/** Безопасное имя для заголовка скачивания */
export function safeFileName(name: string): string {
  const cleaned = name.replace(/[\r\n"\\/]/g, "_").trim();
  return cleaned.slice(0, 200) || "file";
}
