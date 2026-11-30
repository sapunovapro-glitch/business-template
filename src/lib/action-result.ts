import type { z } from "zod";

// Единый формат ответа server actions: либо успех, либо понятная пользователю ошибка.
// Подробности ошибки пишем в лог сервера, а пользователю показываем простой текст.

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    result[key] ??= issue.message;
  }
  return result;
}

export function validationFailed(error: z.ZodError): ActionResult<never> {
  return { ok: false, error: "Проверьте правильность заполнения", fieldErrors: fieldErrors(error) };
}

export function unexpectedError(context: string, error: unknown): ActionResult<never> {
  console.error(`[${context}]`, error);
  return { ok: false, error: "Что-то пошло не так. Попробуйте ещё раз." };
}
