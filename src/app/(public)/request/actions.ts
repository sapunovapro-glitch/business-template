"use server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { normalizePhone } from "@/lib/leads";
import { getRequestIp } from "@/lib/session";
import { notifyTelegram } from "@/lib/telegram";
import { siteUrl } from "@/lib/payments";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// Публичная форма «Оставить заявку» (урок 7). Вход не нужен — поэтому особые меры:
// - проверка всех полей на сервере;
// - согласие на обработку персональных данных обязательно;
// - не больше 5 заявок за 10 минут с одного адреса (защита от спама);
// - скрытое поле-ловушка для роботов.

const LIMIT = 5;
const WINDOW_MS = 10 * 60_000;
const recent = new Map<string, number[]>();

function tooMany(ip: string): boolean {
  const now = Date.now();
  const times = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  times.push(now);
  recent.set(ip, times);
  return times.length > LIMIT;
}

const emptyToUndefined = (value: unknown) => (value === "" || value === null ? undefined : value);

const schema = z.object({
  name: z.string().trim().min(1, "Укажите имя").max(100),
  phone: z.string().trim().min(1, "Укажите телефон").max(30),
  email: z.preprocess(emptyToUndefined, z.email("Неверная почта").optional()),
  courseId: z.preprocess(emptyToUndefined, z.string().max(50).optional()),
  comment: z.string().trim().max(1000).default(""),
  consent: z.preprocess((v) => v === "on" || v === true, z.literal(true, "Нужно согласие на обработку персональных данных")),
  // Поле-ловушка: человек его не видит и не заполняет
  website: z.string().max(0).optional().or(z.literal("")),
});

export async function submitRequest(input: unknown): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const ip = (await getRequestIp()) ?? "unknown";
  if (tooMany(ip)) return { ok: false, error: "Слишком много заявок. Попробуйте через 10 минут." };

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return { ok: false, error: "Проверьте телефон", fieldErrors: { phone: "Неверный телефон" } };

  try {
    const course = parsed.data.courseId
      ? await db.course.findFirst({ where: { id: parsed.data.courseId, published: true }, select: { id: true, title: true } })
      : null;
    const lead = await db.lead.create({
      data: {
        name: parsed.data.name,
        phone,
        email: parsed.data.email ?? "",
        source: "site",
        courseId: course?.id,
        // Вопрос клиента — первый комментарий заявки (без автора-сотрудника)
        ...(parsed.data.comment && { comments: { create: { text: parsed.data.comment } } }),
      },
    });
    await logAction({ action: "lead.created", entity: "lead", entityId: lead.id, details: { to: "с сайта" }, ipAddress: ip });
    await notifyTelegram(
      `Новая заявка с сайта: ${lead.name}${course ? `, курс «${course.title}»` : ""}\nОткрыть: ${siteUrl(`/leads/${lead.id}`)}`,
      // Модуль автоматизации, урок 3: ИИ готовит ответ клиенту
      { buttons: [[{ text: "Подготовить ответ", callback_data: `lead:reply:${lead.id}` }]] },
    );
    return { ok: true, message: "Спасибо! Мы свяжемся с вами в ближайшее время." };
  } catch (error) {
    return unexpectedError("request.submit", error);
  }
}
