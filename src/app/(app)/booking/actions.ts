"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { getAvailableSlots, isOverlapError } from "@/lib/booking";
import { formatDateTime } from "@/lib/format";
import { checkout, CheckoutError } from "@/lib/payments/checkout";
import { checkPermission, getRequestIp } from "@/lib/session";
import { notifyTelegram } from "@/lib/telegram";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// Запись ученика на консультацию.
// Порядок: права → проверка данных → время действительно свободно → запись → журнал → Telegram → оплата.

const createSchema = z.object({
  typeId: z.string().min(1),
  startsAt: z.iso.datetime("Неверное время"),
  comment: z.string().trim().max(500, "Комментарий не длиннее 500 символов").default(""),
  // Согласие на обработку персональных данных (152-ФЗ) — обязательно
  consent: z.literal(true, "Нужно согласие на обработку персональных данных"),
});

export async function createBooking(input: unknown): Promise<ActionResult<{ url?: string }>> {
  const access = await checkPermission("booking.create");
  if (!access.ok) return access;
  const user = access.user;

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { typeId, startsAt, comment } = parsed.data;

  const type = await db.consultationType.findFirst({ where: { id: typeId, active: true } });
  if (!type) return { ok: false, error: "Такой консультации нет" };

  // Время должно быть одним из свободных окон — проверяем на сервере, а не верим браузеру
  const start = new Date(startsAt);
  const slots = await getAvailableSlots(type.durationMinutes);
  const slot = slots.find((s) => s.start.getTime() === start.getTime());
  if (!slot) return { ok: false, error: "Это время уже занято или недоступно. Выберите другое." };

  let bookingId: string;
  try {
    const booking = await db.booking.create({
      data: { userId: user.id, typeId: type.id, startsAt: slot.start, endsAt: slot.end, comment },
    });
    bookingId = booking.id;
  } catch (error) {
    // Два ученика нажали одновременно: база пропустила только одну запись
    if (isOverlapError(error)) return { ok: false, error: "Это время только что заняли. Выберите другое." };
    return unexpectedError("booking.create", error);
  }

  await logAction({
    userId: user.id,
    action: "booking.created",
    entity: "booking",
    entityId: bookingId,
    details: { type: type.title, startsAt: slot.start.toISOString() },
    ipAddress: await getRequestIp(),
  });
  await notifyTelegram(`Новая запись: ${type.title}\n${formatDateTime(slot.start)}\n${user.name}, ${user.email}`);
  revalidatePath("/booking");
  revalidatePath("/bookings");

  // Бесплатная консультация — готово. Платная — сразу к оплате
  if (type.price.isZero()) return { ok: true, message: "Вы записаны" };
  try {
    const { url } = await checkout({
      user,
      title: `Консультация: ${type.title}`,
      amount: type.price,
      description: `Консультация «${type.title}», ${formatDateTime(slot.start)}`,
      bookingId,
      returnPath: "/booking",
    });
    return { ok: true, data: { url } };
  } catch (error) {
    if (error instanceof CheckoutError) return { ok: true, message: `Вы записаны. ${error.message}` };
    console.error("[booking] оплата не создана", error);
    return { ok: true, message: "Вы записаны. Оплатить можно позже в разделе «Мои записи»." };
  }
}

const idSchema = z.object({ bookingId: z.string().min(1) });

/** Ученик отменяет свою будущую запись. */
export async function cancelMyBooking(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("booking.create");
  if (!access.ok) return access;

  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  // Только своя запись: чужую «не найдено»
  const booking = await db.booking.findFirst({
    where: { id: parsed.data.bookingId, userId: access.user.id, status: "active" },
    include: { type: { select: { title: true } } },
  });
  if (!booking) return { ok: false, error: "Запись не найдена" };
  if (booking.startsAt <= new Date()) return { ok: false, error: "Прошедшую запись отменить нельзя" };

  await db.booking.update({ where: { id: booking.id }, data: { status: "canceled" } });
  await logAction({
    userId: access.user.id,
    action: "booking.canceled",
    entity: "booking",
    entityId: booking.id,
    details: { by: "student", type: booking.type.title },
    ipAddress: await getRequestIp(),
  });
  await notifyTelegram(`Отмена записи: ${booking.type.title}\n${formatDateTime(booking.startsAt)}\n${access.user.name}`);
  revalidatePath("/booking");
  revalidatePath("/bookings");
  return { ok: true, message: "Запись отменена" };
}

/** Оплатить уже созданную запись (если ученик не оплатил сразу). */
export async function payBooking(input: unknown): Promise<ActionResult<{ url: string }>> {
  const access = await checkPermission("booking.create");
  if (!access.ok) return access;

  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  const booking = await db.booking.findFirst({
    where: { id: parsed.data.bookingId, userId: access.user.id, status: "active" },
    include: { type: true, orders: { where: { status: "paid" }, select: { id: true } } },
  });
  if (!booking) return { ok: false, error: "Запись не найдена" };
  if (booking.orders.length > 0) return { ok: false, error: "Запись уже оплачена" };
  if (booking.type.price.isZero()) return { ok: false, error: "Эта консультация бесплатная" };

  try {
    const { url } = await checkout({
      user: access.user,
      title: `Консультация: ${booking.type.title}`,
      amount: booking.type.price,
      description: `Консультация «${booking.type.title}», ${formatDateTime(booking.startsAt)}`,
      bookingId: booking.id,
      returnPath: "/booking",
    });
    return { ok: true, data: { url } };
  } catch (error) {
    if (error instanceof CheckoutError) return { ok: false, error: error.message };
    return unexpectedError("booking.pay", error);
  }
}
