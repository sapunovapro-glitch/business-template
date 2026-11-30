// Общие настройки приложения. Название меняйте здесь —
// оно появится в меню, на странице входа и во вкладке браузера.

export const APP_NAME = process.env.APP_NAME || "Бизнес-сервис";

// Загрузка файлов
export const MAX_UPLOAD_SIZE = 10 * 1024 * 1024; // 10 МБ
export const ALLOWED_UPLOAD_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};

// Сколько строк показывать в таблицах на одной странице
export const PAGE_SIZE = 20;
