"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { checkPermission, getRequestIp } from "@/lib/session";
import { embeddableVideoUrl } from "@/lib/video";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// Уроки курса (урок 6): добавляет и меняет только эксперт.

const emptyToUndefined = (value: unknown) => (value === "" || value === null ? undefined : value);

const lessonSchema = z.object({
  courseId: z.string().min(1),
  id: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  title: z.string().trim().min(1, "Укажите название").max(200),
  position: z.coerce.number("Укажите номер").int().min(1, "Номер от 1").max(1000),
  content: z.string().trim().max(20_000, "Текст не длиннее 20 000 символов").default(""),
  videoUrl: z.preprocess(emptyToUndefined, z.string().trim().max(500).optional()),
  published: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()),
});

export async function saveLesson(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("lessons.manage");
  if (!access.ok) return access;
  const parsed = lessonSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { id, courseId, videoUrl, ...data } = parsed.data;

  // Видео — только с разрешённых видеохостингов
  let video: string | null = null;
  if (videoUrl) {
    video = embeddableVideoUrl(videoUrl);
    if (!video) {
      return {
        ok: false,
        error: "Проверьте ссылку на видео",
        fieldErrors: { videoUrl: "Нужна ссылка https с Kinescope, VK Видео, Rutube или YouTube" },
      };
    }
  }

  try {
    const course = await db.course.findUnique({ where: { id: courseId }, select: { id: true } });
    if (!course) return { ok: false, error: "Курс не найден" };

    const lesson = id
      ? await db.lesson.update({ where: { id, courseId }, data: { ...data, videoUrl: video } })
      : await db.lesson.create({ data: { ...data, courseId, videoUrl: video } });
    await logAction({
      userId: access.user.id,
      action: id ? "lesson.updated" : "lesson.created",
      entity: "lesson",
      entityId: lesson.id,
      details: { title: lesson.title },
      ipAddress: await getRequestIp(),
    });
    revalidatePath(`/courses/${courseId}/lessons`);
    return { ok: true, message: id ? "Урок сохранён" : "Урок добавлен" };
  } catch (error) {
    return unexpectedError("lessons.save", error);
  }
}

const idSchema = z.object({ lessonId: z.string().min(1) });

export async function deleteLesson(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("lessons.manage");
  if (!access.ok) return access;
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  const lesson = await db.lesson.findUnique({ where: { id: parsed.data.lessonId }, select: { id: true, title: true, courseId: true } });
  if (!lesson) return { ok: false, error: "Урок не найден" };
  try {
    await db.lesson.delete({ where: { id: lesson.id } });
    await logAction({
      userId: access.user.id,
      action: "lesson.deleted",
      entity: "lesson",
      entityId: lesson.id,
      details: { title: lesson.title },
      ipAddress: await getRequestIp(),
    });
    revalidatePath(`/courses/${lesson.courseId}/lessons`);
    return { ok: true, message: "Урок удалён" };
  } catch (error) {
    return unexpectedError("lessons.delete", error);
  }
}

const materialSchema = z.object({ lessonId: z.string().min(1), fileId: z.string().min(1) });

/** Прикрепить к уроку файл, который эксперт только что загрузил. */
export async function attachMaterial(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("lessons.manage");
  if (!access.ok) return access;
  const parsed = materialSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { lessonId, fileId } = parsed.data;

  // Прикреплять можно только свои файлы
  const [lesson, file] = await Promise.all([
    db.lesson.findUnique({ where: { id: lessonId }, select: { courseId: true, title: true } }),
    db.fileUpload.findFirst({ where: { id: fileId, ownerId: access.user.id }, select: { name: true } }),
  ]);
  if (!lesson || !file) return { ok: false, error: "Урок или файл не найден" };

  try {
    await db.lessonMaterial.upsert({ where: { lessonId_fileId: { lessonId, fileId } }, update: {}, create: { lessonId, fileId } });
    await logAction({
      userId: access.user.id,
      action: "lesson.material_added",
      entity: "lesson",
      entityId: lessonId,
      details: { file: file.name, lesson: lesson.title },
      ipAddress: await getRequestIp(),
    });
    revalidatePath(`/courses/${lesson.courseId}/lessons`);
    return { ok: true, message: "Материал добавлен" };
  } catch (error) {
    return unexpectedError("lessons.attach", error);
  }
}

export async function removeMaterial(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("lessons.manage");
  if (!access.ok) return access;
  const parsed = z.object({ materialId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  const material = await db.lessonMaterial.findUnique({
    where: { id: parsed.data.materialId },
    include: { lesson: { select: { courseId: true, title: true } }, file: { select: { name: true } } },
  });
  if (!material) return { ok: false, error: "Материал не найден" };
  try {
    // Убираем из урока; сам файл остаётся в разделе «Файлы» эксперта
    await db.lessonMaterial.delete({ where: { id: material.id } });
    await logAction({
      userId: access.user.id,
      action: "lesson.material_removed",
      entity: "lesson",
      entityId: material.lessonId,
      details: { file: material.file.name },
      ipAddress: await getRequestIp(),
    });
    revalidatePath(`/courses/${material.lesson.courseId}/lessons`);
    return { ok: true, message: "Материал убран из урока" };
  } catch (error) {
    return unexpectedError("lessons.removeMaterial", error);
  }
}
