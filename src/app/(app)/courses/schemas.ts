import { z } from "zod";

// Правила проверки данных раздела «Курсы».
// Проверяем на сервере всегда, даже если форма проверяет данные сама.

// Пустое поле формы приходит как "" — превращаем его в «не указано»
const emptyToUndefined = (value: unknown) => (value === "" || value === null ? undefined : value);

export const courseSchema = z.object({
  title: z.string().trim().min(1, "Укажите название").max(150, "Слишком длинное название"),
  description: z.string().trim().max(2000, "Описание не длиннее 2000 символов").default(""),
  price: z.coerce
    .number("Укажите цену числом")
    .min(0, "Цена не может быть отрицательной")
    .max(10_000_000, "Слишком большая цена")
    .multipleOf(0.01, "Не больше двух знаков после запятой"),
  durationWeeks: z.preprocess(
    emptyToUndefined,
    z.coerce.number("Укажите число недель").int("Целое число недель").min(1, "Хотя бы 1 неделя").max(520).optional(),
  ),
  // Ссылка на оплату из личного кабинета банка (урок 4). Только https
  paymentLink: z.preprocess(
    emptyToUndefined,
    z.url({ protocol: /^https$/, message: "Вставьте ссылку, которая начинается с https://" }).max(500).optional(),
  ),
  // Галочка формы приходит как "on", отсутствие галочки — как пустое значение
  published: z.preprocess((value) => value === true || value === "on" || value === "true", z.boolean()),
});

export const updateCourseSchema = courseSchema.extend({
  id: z.string().min(1),
});

export const deleteCourseSchema = z.object({
  id: z.string().min(1),
});
