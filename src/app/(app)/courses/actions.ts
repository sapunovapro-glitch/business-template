"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { checkPermission, getRequestIp } from "@/lib/session";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";
import { z } from "zod";
import { COURSE_FORMAT_LABELS } from "@/lib/catalog";
import { parseCsv } from "@/lib/leads";
import { courseSchema, deleteCourseSchema, updateCourseSchema } from "./schemas";

// Действия раздела «Курсы».
// Порядок всегда один: 1) права → 2) проверка данных → 3) база → 4) журнал → 5) обновить страницу.

export async function createCourse(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("courses.manage");
  if (!access.ok) return access;

  const parsed = courseSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  try {
    const { directionId, ...data } = parsed.data;
    const direction = directionId ? await db.direction.findUnique({ where: { id: directionId }, select: { id: true } }) : null;
    const course = await db.course.create({ data: { ...data, directionId: direction?.id }, select: { id: true, title: true } });
    await logAction({
      userId: access.user.id,
      action: "course.created",
      entity: "course",
      entityId: course.id,
      details: { title: course.title },
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/courses");
    return { ok: true, message: "Курс добавлен" };
  } catch (error) {
    return unexpectedError("courses.create", error);
  }
}

export async function updateCourse(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("courses.manage");
  if (!access.ok) return access;

  const parsed = updateCourseSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { id, ...data } = parsed.data;

  try {
    const exists = await db.course.findUnique({ where: { id }, select: { id: true } });
    if (!exists) return { ok: false, error: "Курс не найден" };

    const direction = data.directionId ? await db.direction.findUnique({ where: { id: data.directionId }, select: { id: true } }) : null;
    await db.course.update({
      where: { id },
      data: {
        ...data,
        durationWeeks: data.durationWeeks ?? null,
        paymentLink: data.paymentLink ?? null,
        directionId: direction?.id ?? null,
      },
    });
    await logAction({
      userId: access.user.id,
      action: "course.updated",
      entity: "course",
      entityId: id,
      details: { title: data.title },
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/courses");
    return { ok: true, message: "Курс сохранён" };
  } catch (error) {
    return unexpectedError("courses.update", error);
  }
}

export async function deleteCourse(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("courses.manage");
  if (!access.ok) return access;

  const parsed = deleteCourseSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { id } = parsed.data;

  try {
    const course = await db.course.findUnique({ where: { id }, select: { title: true } });
    if (!course) return { ok: false, error: "Курс не найден" };

    await db.course.delete({ where: { id } });
    await logAction({
      userId: access.user.id,
      action: "course.deleted",
      entity: "course",
      entityId: id,
      details: { title: course.title },
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/courses");
    return { ok: true, message: "Курс удалён" };
  } catch (error) {
    return unexpectedError("courses.delete", error);
  }
}

// ─── Каталог (урок 9): обложки, направления, загрузка из Excel ──────────

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export async function setCourseCover(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("courses.manage");
  if (!access.ok) return access;
  const parsed = z.object({ courseId: z.string().min(1), fileId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  // Обложка — только своя картинка
  const file = await db.fileUpload.findFirst({
    where: { id: parsed.data.fileId, ownerId: access.user.id, mimeType: { in: IMAGE_TYPES } },
    select: { id: true },
  });
  if (!file) return { ok: false, error: "Нужна картинка JPG, PNG или WEBP" };
  const course = await db.course.findUnique({ where: { id: parsed.data.courseId }, select: { id: true, title: true } });
  if (!course) return { ok: false, error: "Курс не найден" };

  await db.course.update({ where: { id: course.id }, data: { coverFileId: file.id } });
  await logAction({
    userId: access.user.id,
    action: "course.updated",
    entity: "course",
    entityId: course.id,
    details: { title: course.title, cover: true },
    ipAddress: await getRequestIp(),
  });
  revalidatePath("/courses");
  return { ok: true, message: "Обложка сохранена" };
}

export async function addDirection(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("courses.manage");
  if (!access.ok) return access;
  const parsed = z.object({ title: z.string().trim().min(1, "Укажите название").max(60) }).safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const exists = await db.direction.findUnique({ where: { title: parsed.data.title } });
  if (exists) return { ok: false, error: "Такое направление уже есть" };
  await db.direction.create({ data: { title: parsed.data.title, position: await db.direction.count() } });
  revalidatePath("/courses");
  return { ok: true, message: "Направление добавлено" };
}

export async function deleteDirection(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("courses.manage");
  if (!access.ok) return access;
  const parsed = z.object({ id: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  // Курсы направления не удаляются — у них просто пропадёт направление
  await db.direction.deleteMany({ where: { id: parsed.data.id } });
  revalidatePath("/courses");
  return { ok: true, message: "Направление удалено" };
}

/** Загрузка курсов из Excel (CSV): Название, Описание, Цена, Длительность, Направление, Формат. Дубли по названию пропускаются. */
export async function importCourses(input: unknown): Promise<ActionResult<{ added: number; skipped: number; errors: string[] }>> {
  const access = await checkPermission("courses.manage");
  if (!access.ok) return access;
  const parsed = z.object({ text: z.string().max(5_000_000) }).safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  const rows = parseCsv(parsed.data.text);
  if (rows.length < 2) return { ok: false, error: "В файле нет строк с курсами" };
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (names: string[]) => header.findIndex((h) => names.includes(h));
  const c = {
    title: col(["название", "курс", "title"]),
    description: col(["описание", "description"]),
    price: col(["цена", "стоимость", "price"]),
    weeks: col(["длительность", "недель", "weeks"]),
    direction: col(["направление", "категория", "direction"]),
    format: col(["формат", "format"]),
  };
  if (c.title < 0 || c.price < 0) return { ok: false, error: "В первой строке нужны столбцы «Название» и «Цена»" };

  const existing = new Set((await db.course.findMany({ select: { title: true } })).map((x) => x.title.toLowerCase()));
  const directions = new Map((await db.direction.findMany()).map((d) => [d.title.toLowerCase(), d.id]));
  const errors: string[] = [];
  let added = 0;
  let skipped = 0;

  for (const [i, row] of rows.slice(1).entries()) {
    const get = (index: number) => (index >= 0 ? (row[index] ?? "").trim() : "");
    const line = i + 2;
    const candidate = courseSchema.safeParse({
      title: get(c.title),
      description: get(c.description),
      price: get(c.price).replace(/\s/g, "").replace(",", "."),
      durationWeeks: get(c.weeks),
      format: findFormat(get(c.format)),
      published: true,
    });
    if (!candidate.success) {
      errors.push(`Строка ${line}: ${candidate.error.issues[0]?.message ?? "ошибка"}`);
      continue;
    }
    if (existing.has(candidate.data.title.toLowerCase())) {
      skipped++;
      continue;
    }
    // Новое направление создаётся само
    let directionId: string | undefined;
    const directionTitle = get(c.direction).slice(0, 60);
    if (directionTitle) {
      directionId = directions.get(directionTitle.toLowerCase());
      if (!directionId) {
        directionId = (await db.direction.create({ data: { title: directionTitle, position: directions.size } })).id;
        directions.set(directionTitle.toLowerCase(), directionId);
      }
    }
    const data = { ...candidate.data, directionId };
    await db.course.create({ data });
    existing.add(candidate.data.title.toLowerCase());
    added++;
  }

  await logAction({
    userId: access.user.id,
    action: "course.created",
    entity: "course",
    details: { imported: added, skipped, errors: errors.length },
    ipAddress: await getRequestIp(),
  });
  revalidatePath("/courses");
  return { ok: true, data: { added, skipped, errors: errors.slice(0, 20) }, message: `Загружено курсов: ${added}` };
}

function findFormat(value: string): string {
  const v = value.toLowerCase();
  if (!v) return "online";
  const match = Object.entries(COURSE_FORMAT_LABELS).find(([key, label]) => key === v || label.toLowerCase() === v);
  return match ? match[0] : "online";
}
