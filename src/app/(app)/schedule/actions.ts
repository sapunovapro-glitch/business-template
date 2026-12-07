"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { timeToMinute } from "@/lib/schedule";
import { checkPermission, getRequestIp } from "@/lib/session";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// Настройки записи (урок 5): виды консультаций, рабочие часы, выходные. Только эксперт.

const emptyToUndefined = (value: unknown) => (value === "" || value === null ? undefined : value);

const typeSchema = z.object({
  title: z.string().trim().min(1, "Укажите название").max(120),
  description: z.string().trim().max(1000).default(""),
  durationMinutes: z.coerce.number("Укажите длительность").int().min(15, "Не меньше 15 минут").max(480, "Не больше 8 часов"),
  price: z.coerce.number("Укажите цену").min(0, "Цена не может быть отрицательной").max(1_000_000).multipleOf(0.01),
  active: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()),
  id: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
});

export async function saveConsultationType(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("schedule.manage");
  if (!access.ok) return access;
  const parsed = typeSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { id, ...data } = parsed.data;

  try {
    const saved = id
      ? await db.consultationType.update({ where: { id }, data })
      : await db.consultationType.create({ data });
    await logAction({
      userId: access.user.id,
      action: id ? "consultation_type.updated" : "consultation_type.created",
      entity: "consultation_type",
      entityId: saved.id,
      details: { title: saved.title },
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/schedule");
    return { ok: true, message: id ? "Сохранено" : "Консультация добавлена" };
  } catch (error) {
    return unexpectedError("schedule.saveType", error);
  }
}

// Рабочие часы: по одному промежутку на день недели. Пустой день — выходной
const hoursSchema = z.object(
  Object.fromEntries(
    [1, 2, 3, 4, 5, 6, 7].flatMap((d) => [
      [`on${d}`, z.preprocess((v) => v === "on" || v === true, z.boolean())],
      [`start${d}`, z.string().default("")],
      [`end${d}`, z.string().default("")],
    ]),
  ),
);

export async function saveWorkingHours(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("schedule.manage");
  if (!access.ok) return access;
  const parsed = hoursSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const values = parsed.data as Record<string, string | boolean>;

  const rows: { weekday: number; startMinute: number; endMinute: number }[] = [];
  const errors: Record<string, string> = {};
  for (let d = 1; d <= 7; d++) {
    if (!values[`on${d}`]) continue;
    const start = timeToMinute(String(values[`start${d}`]));
    const end = timeToMinute(String(values[`end${d}`]));
    if (start === null || end === null) errors[`start${d}`] = "Время в формате 10:00";
    else if (end <= start) errors[`start${d}`] = "Конец позже начала";
    else rows.push({ weekday: d, startMinute: start, endMinute: end });
  }
  if (Object.keys(errors).length > 0) return { ok: false, error: "Проверьте время", fieldErrors: errors };

  try {
    await db.$transaction([db.workingHours.deleteMany(), db.workingHours.createMany({ data: rows })]);
    await logAction({
      userId: access.user.id,
      action: "schedule.updated",
      entity: "working_hours",
      details: { days: rows.length },
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/schedule");
    return { ok: true, message: "Рабочие часы сохранены" };
  } catch (error) {
    return unexpectedError("schedule.hours", error);
  }
}

const dayOffSchema = z.object({
  date: z.iso.date("Выберите дату"),
  note: z.string().trim().max(100).default(""),
});

export async function addDayOff(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("schedule.manage");
  if (!access.ok) return access;
  const parsed = dayOffSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  try {
    // Дата без времени: храним как полночь UTC этого дня
    const date = new Date(`${parsed.data.date}T00:00:00Z`);
    await db.dayOff.upsert({ where: { date }, update: { note: parsed.data.note }, create: { date, note: parsed.data.note } });
    await logAction({
      userId: access.user.id,
      action: "schedule.updated",
      entity: "day_off",
      details: { date: parsed.data.date },
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/schedule");
    return { ok: true, message: "Выходной добавлен" };
  } catch (error) {
    return unexpectedError("schedule.dayOff", error);
  }
}

export async function removeDayOff(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("schedule.manage");
  if (!access.ok) return access;
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  try {
    await db.dayOff.deleteMany({ where: { id: parsed.data.id } });
    revalidatePath("/schedule");
    return { ok: true, message: "Выходной убран" };
  } catch (error) {
    return unexpectedError("schedule.removeDayOff", error);
  }
}
