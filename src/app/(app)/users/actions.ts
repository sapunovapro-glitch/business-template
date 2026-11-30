"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { checkPermission, getRequestIp } from "@/lib/session";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";
import { changeRoleSchema, createUserSchema, setBannedSchema } from "./schemas";

// Действия раздела «Пользователи».
// Порядок в каждом действии всегда один и тот же:
// 1) проверить права → 2) проверить данные → 3) изменить базу → 4) записать в журнал → 5) обновить страницу.

export async function createUser(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("users.manage");
  if (!access.ok) return access;

  const parsed = createUserSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { name, email, password, role } = parsed.data;

  try {
    const exists = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (exists) {
      return { ok: false, error: "Пользователь с такой почтой уже есть", fieldErrors: { email: "Почта уже занята" } };
    }

    // Пароль шифруем тем же способом, что и при обычной регистрации
    const ctx = await auth.$context;
    const passwordHash = await ctx.password.hash(password);
    const userId = randomUUID();

    await db.$transaction([
      db.user.create({ data: { id: userId, name, email, role, emailVerified: false } }),
      db.account.create({
        data: { id: randomUUID(), userId, accountId: userId, providerId: "credential", password: passwordHash },
      }),
    ]);

    await logAction({
      userId: access.user.id,
      action: "user.created",
      entity: "user",
      entityId: userId,
      details: { email, role },
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/users");
    return { ok: true, message: "Пользователь добавлен" };
  } catch (error) {
    return unexpectedError("users.create", error);
  }
}

export async function changeRole(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("users.manage");
  if (!access.ok) return access;

  const parsed = changeRoleSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { userId, role } = parsed.data;

  // Владелец не может случайно лишить прав сам себя
  if (userId === access.user.id) return { ok: false, error: "Нельзя изменить собственную роль" };

  try {
    const user = await db.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (!user) return { ok: false, error: "Пользователь не найден" };
    if (user.role === role) return { ok: true };

    await db.user.update({ where: { id: userId }, data: { role } });
    await logAction({
      userId: access.user.id,
      action: "user.role_changed",
      entity: "user",
      entityId: userId,
      details: { from: user.role, to: role },
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/users");
    return { ok: true, message: "Роль изменена" };
  } catch (error) {
    return unexpectedError("users.changeRole", error);
  }
}

export async function setBanned(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("users.manage");
  if (!access.ok) return access;

  const parsed = setBannedSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { userId, banned } = parsed.data;

  if (userId === access.user.id) return { ok: false, error: "Нельзя заблокировать самого себя" };

  try {
    const user = await db.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) return { ok: false, error: "Пользователь не найден" };

    await db.$transaction([
      db.user.update({ where: { id: userId }, data: { banned } }),
      // При блокировке сразу завершаем все его сессии
      ...(banned ? [db.session.deleteMany({ where: { userId } })] : []),
    ]);
    await logAction({
      userId: access.user.id,
      action: banned ? "user.banned" : "user.unbanned",
      entity: "user",
      entityId: userId,
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/users");
    return { ok: true, message: banned ? "Пользователь заблокирован" : "Пользователь разблокирован" };
  } catch (error) {
    return unexpectedError("users.setBanned", error);
  }
}
