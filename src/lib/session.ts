import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { can, isRole, type Permission, type Role } from "@/lib/roles";

// Проверка «кто сейчас вошёл» — только через эти функции.
// Вызывайте их в каждой странице, server action и API-маршруте,
// которые работают с данными. Прятать кнопки в интерфейсе недостаточно.

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: Role;
};

// cache() — чтобы за один запрос не ходить в базу несколько раз
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;

  // Роль и блокировку всегда берём из базы, а не из cookie
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true, image: true, role: true, banned: true },
  });
  if (!user || user.banned || !isRole(user.role)) return null;

  return { id: user.id, name: user.name, email: user.email, image: user.image, role: user.role };
});

/** Пользователь должен войти. Иначе — на страницу входа. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/**
 * Пользователь должен иметь право на действие. Иначе — страница «не найдено»,
 * чтобы не подсказывать, что такой раздел вообще существует.
 */
export async function requirePermission(permission: Permission): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user.role, permission)) notFound();
  return user;
}

/** Для server actions: возвращает ошибку вместо перехода на другую страницу. */
export async function checkPermission(
  permission: Permission,
): Promise<{ ok: true; user: CurrentUser } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Нужно войти в систему" };
  if (!can(user.role, permission)) return { ok: false, error: "Недостаточно прав" };
  return { ok: true, user };
}

/** IP-адрес запроса — для журнала действий */
export async function getRequestIp(): Promise<string | undefined> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || undefined;
}
