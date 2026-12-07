"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { checkPermission, getRequestIp } from "@/lib/session";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// Ручные действия эксперта с оплатами:
// - отметить оплату вручную (оплата по ссылке банка, перевод на счёт);
// - отметить возврат (сам возврат делается в личном кабинете банка);
// - отменить неоплаченный заказ.

const schema = z.object({ orderId: z.string().min(1) });

async function change(
  input: unknown,
  from: string[],
  to: string,
  action: string,
  message: string,
): Promise<ActionResult> {
  const access = await checkPermission("payments.manage");
  if (!access.ok) return access;

  const parsed = schema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { orderId } = parsed.data;

  try {
    const order = await db.order.findUnique({ where: { id: orderId }, select: { title: true, status: true } });
    if (!order) return { ok: false, error: "Заказ не найден" };

    const updated = await db.order.updateMany({
      where: { id: orderId, status: { in: from } },
      data: { status: to, ...(to === "paid" && { paidAt: new Date() }) },
    });
    if (updated.count === 0) return { ok: false, error: "Статус заказа уже изменился. Обновите страницу." };

    await logAction({
      userId: access.user.id,
      action,
      entity: "order",
      entityId: orderId,
      details: { title: order.title, from: order.status, to },
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/payments");
    return { ok: true, message };
  } catch (error) {
    return unexpectedError(`payments.${action}`, error);
  }
}

export async function markPaid(input: unknown) {
  return change(input, ["pending", "failed"], "paid", "order.marked_paid", "Оплата отмечена");
}

export async function markRefunded(input: unknown) {
  return change(input, ["paid"], "refunded", "order.refunded", "Возврат отмечен");
}

export async function cancelOrder(input: unknown) {
  return change(input, ["pending", "failed"], "canceled", "order.canceled", "Заказ отменён");
}
