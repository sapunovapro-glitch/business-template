"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { getAvailableSlots, isOverlapError } from "@/lib/booking";
import { formatDateTime } from "@/lib/format";
import { checkPermission, getRequestIp } from "@/lib/session";
import { notifyTelegram } from "@/lib/telegram";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// Действия эксперта с записями: отмена и перенос.

const cancelSchema = z.object({ bookingId: z.string().min(1) });

export async function cancelBooking(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("bookings.manage");
  if (!access.ok) return access;
  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  const booking = await db.booking.findFirst({
    where: { id: parsed.data.bookingId, status: "active" },
    include: { type: { select: { title: true } }, user: { select: { name: true } } },
  });
  if (!booking) return { ok: false, error: "Запись не найдена" };

  try {
    await db.booking.update({ where: { id: booking.id }, data: { status: "canceled" } });
    await logAction({
      userId: access.user.id,
      action: "booking.canceled",
      entity: "booking",
      entityId: booking.id,
      details: { by: "expert", type: booking.type.title, student: booking.user.name },
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/bookings");
    return { ok: true, message: "Запись отменена. Предупредите ученика." };
  } catch (error) {
    return unexpectedError("bookings.cancel", error);
  }
}

const rescheduleSchema = z.object({
  bookingId: z.string().min(1),
  startsAt: z.iso.datetime("Выберите новое время"),
});

export async function rescheduleBooking(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("bookings.manage");
  if (!access.ok) return access;
  const parsed = rescheduleSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  const booking = await db.booking.findFirst({
    where: { id: parsed.data.bookingId, status: "active" },
    include: { type: true, user: { select: { name: true } } },
  });
  if (!booking) return { ok: false, error: "Запись не найдена" };

  // Новое время должно быть свободным (саму переносимую запись не считаем занятой)
  const start = new Date(parsed.data.startsAt);
  const slots = await getAvailableSlots(booking.type.durationMinutes, { excludeBookingId: booking.id });
  const slot = slots.find((s) => s.start.getTime() === start.getTime());
  if (!slot) return { ok: false, error: "Это время занято или недоступно" };

  try {
    await db.booking.update({ where: { id: booking.id }, data: { startsAt: slot.start, endsAt: slot.end } });
  } catch (error) {
    if (isOverlapError(error)) return { ok: false, error: "Это время только что заняли" };
    return unexpectedError("bookings.reschedule", error);
  }
  await logAction({
    userId: access.user.id,
    action: "booking.rescheduled",
    entity: "booking",
    entityId: booking.id,
    details: { from: booking.startsAt.toISOString(), to: slot.start.toISOString(), student: booking.user.name },
    ipAddress: await getRequestIp(),
  });
  await notifyTelegram(`Перенос записи: ${booking.type.title}\n${booking.user.name}\n${formatDateTime(booking.startsAt)} → ${formatDateTime(slot.start)}`);
  revalidatePath("/bookings");
  return { ok: true, message: "Запись перенесена. Предупредите ученика." };
}

/** Свободное время для переноса (для окна выбора). */
export async function slotsForReschedule(input: unknown): Promise<ActionResult<{ slots: string[] }>> {
  const access = await checkPermission("bookings.manage");
  if (!access.ok) return access;
  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  const booking = await db.booking.findFirst({ where: { id: parsed.data.bookingId, status: "active" }, include: { type: true } });
  if (!booking) return { ok: false, error: "Запись не найдена" };
  const slots = await getAvailableSlots(booking.type.durationMinutes, { excludeBookingId: booking.id });
  return { ok: true, data: { slots: slots.map((s) => s.start.toISOString()) } };
}
