import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

// Журнал действий: кто, что и когда сделал.
// Записывайте сюда все важные изменения данных (создание, изменение, удаление, смену прав).
// Никогда не записывайте пароли, токены и другие секреты.

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "user.registered": "Регистрация",
  "auth.signed_in": "Вход в систему",
  "user.created": "Создан пользователь",
  "user.role_changed": "Изменена роль",
  "user.banned": "Пользователь заблокирован",
  "user.unbanned": "Пользователь разблокирован",
  "profile.updated": "Изменён профиль",
  "profile.password_changed": "Изменён пароль",
  "file.uploaded": "Загружен файл",
  "file.deleted": "Удалён файл",
  "course.created": "Добавлен курс",
  "course.updated": "Изменён курс",
  "course.deleted": "Удалён курс",
  "order.created": "Создан заказ на оплату",
  "order.paid": "Оплата получена",
  "order.failed": "Оплата не прошла",
  "order.marked_paid": "Оплата отмечена вручную",
  "order.refunded": "Возврат оплаты",
  "order.canceled": "Заказ отменён",
  "booking.created": "Запись на консультацию",
  "booking.canceled": "Запись отменена",
  "booking.rescheduled": "Запись перенесена",
  "consultation_type.created": "Добавлен вид консультации",
  "consultation_type.updated": "Изменён вид консультации",
  "schedule.updated": "Изменено расписание",
  "lesson.created": "Добавлен урок",
  "lesson.updated": "Изменён урок",
  "lesson.deleted": "Удалён урок",
  "lesson.material_added": "Добавлен материал к уроку",
  "lesson.material_removed": "Удалён материал урока",
  "lead.created": "Новая заявка",
  "lead.status_changed": "Изменён статус заявки",
  "lead.assigned": "Назначен куратор",
  "lead.commented": "Комментарий к заявке",
  "lead.updated": "Изменена заявка",
  "lead.imported": "Загрузка заявок из Excel",
  "telegram.linked": "Подключён Telegram",
  "telegram.unlinked": "Отключён Telegram",
  "mailing.sent": "Отправлена рассылка",
  "mailing.unsubscribed": "Отписка от рассылки",
  "lead.replied": "Ответ на заявку отправлен на почту",
  "knowledge.created": "Добавлено в базу знаний",
  "knowledge.updated": "Изменено в базе знаний",
  "knowledge.deleted": "Удалено из базы знаний",
  "bot.expert_replied": "Эксперт ответил клиенту в боте",
  "bot.data_deleted": "Человек удалил свои данные из бота",
  "bot.reminders_sent": "Напоминания об оплате отправлены вручную",
  "bot.mode_changed": "Кто отвечает в боте: ИИ или эксперт",
  "support.linked": "Ученик подключил бота поддержки",
  "support.unlinked": "Ученик отключил бота поддержки",
  "support.question": "Вопрос ученика куратору",
  "support.answered": "Куратор ответил ученику",
  "report.sent": "Сводка отправлена в Telegram",
  "report.settings_changed": "Изменены настройки сводки",
  "competitor.added": "Добавлен конкурент",
  "competitor.deleted": "Удалён конкурент",
  "market.report": "Отчёт о конкурентах и аудитории",
};

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

type LogInput = {
  userId?: string | null;
  action: string;
  entity?: string;
  entityId?: string;
  details?: Prisma.InputJsonValue;
  ipAddress?: string;
};

export async function logAction(input: LogInput): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        userId: input.userId ?? null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId,
        details: input.details,
        ipAddress: input.ipAddress,
      },
    });
  } catch (error) {
    // Ошибка журнала не должна ломать основное действие пользователя
    console.error("[audit] не удалось записать действие", input.action, error);
  }
}
