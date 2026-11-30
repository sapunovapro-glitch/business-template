import { z } from "zod";
import { ROLES } from "@/lib/roles";

// Правила проверки данных форм раздела «Пользователи».
// Проверяем на сервере всегда, даже если форма проверяет данные сама.

export const createUserSchema = z.object({
  name: z.string().trim().min(1, "Укажите имя").max(100, "Слишком длинное имя"),
  email: z.email("Неверный адрес почты").trim().toLowerCase(),
  password: z.string().min(8, "Пароль не короче 8 символов").max(128),
  role: z.enum(ROLES, "Выберите роль"),
});

export const changeRoleSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(ROLES, "Неизвестная роль"),
});

export const setBannedSchema = z.object({
  userId: z.string().min(1),
  banned: z.boolean(),
});
