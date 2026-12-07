"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { hasCourseAccess } from "@/lib/learning";
import { checkPermission } from "@/lib/session";
import { validationFailed, type ActionResult } from "@/lib/action-result";

// Отметка «урок пройден» (урок 6). Только в оплаченном курсе и только для себя.

const schema = z.object({ lessonId: z.string().min(1), done: z.boolean() });

export async function setLessonDone(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("learn.view");
  if (!access.ok) return access;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { lessonId, done } = parsed.data;
  const userId = access.user.id;

  const lesson = await db.lesson.findFirst({ where: { id: lessonId, published: true }, select: { courseId: true } });
  if (!lesson || !(await hasCourseAccess(access.user, lesson.courseId))) return { ok: false, error: "Урок не найден" };

  if (done) {
    await db.lessonProgress.upsert({ where: { userId_lessonId: { userId, lessonId } }, update: {}, create: { userId, lessonId } });
  } else {
    await db.lessonProgress.deleteMany({ where: { userId, lessonId } });
  }
  revalidatePath(`/learn/${lesson.courseId}`);
  revalidatePath("/learn");
  return { ok: true, message: done ? "Урок пройден" : "Отметка снята" };
}
