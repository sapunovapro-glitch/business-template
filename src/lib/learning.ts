import "server-only";
import { db } from "@/lib/db";
import { can } from "@/lib/roles";

// Доступ к урокам (урок 6): курс открывается только после подтверждённой оплаты.
// Эксперт и кураторы видят все курсы — им нужно проверять уроки.

export async function hasCourseAccess(user: { id: string; role: string }, courseId: string): Promise<boolean> {
  if (can(user.role, "courses.view")) return true;
  const paid = await db.order.findFirst({
    where: { userId: user.id, courseId, status: "paid" },
    select: { id: true },
  });
  return Boolean(paid);
}

/** id курсов, которые ученик оплатил */
export async function paidCourseIds(userId: string): Promise<Set<string>> {
  const orders = await db.order.findMany({
    where: { userId, status: "paid", courseId: { not: null } },
    select: { courseId: true },
  });
  return new Set(orders.map((o) => o.courseId!));
}

/** Может ли пользователь скачать файл как материал урока оплаченного курса */
export async function canDownloadAsMaterial(user: { id: string; role: string }, fileId: string): Promise<boolean> {
  const material = await db.lessonMaterial.findFirst({
    where: { fileId },
    select: { lesson: { select: { published: true, courseId: true } } },
  });
  if (!material) return false;
  if (can(user.role, "courses.view")) return true;
  if (!material.lesson.published) return false;
  return hasCourseAccess(user, material.lesson.courseId);
}
