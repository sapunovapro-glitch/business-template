"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { checkPermission, getRequestIp } from "@/lib/session";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";
import { courseSchema, deleteCourseSchema, updateCourseSchema } from "./schemas";

// Действия раздела «Курсы».
// Порядок всегда один: 1) права → 2) проверка данных → 3) база → 4) журнал → 5) обновить страницу.

export async function createCourse(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("courses.manage");
  if (!access.ok) return access;

  const parsed = courseSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  try {
    const course = await db.course.create({ data: parsed.data, select: { id: true, title: true } });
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

    await db.course.update({
      where: { id },
      data: { ...data, durationWeeks: data.durationWeeks ?? null, paymentLink: data.paymentLink ?? null },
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
