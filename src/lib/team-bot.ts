import "server-only";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { can } from "@/lib/roles";
import { mailMode } from "@/lib/mail";
import { groupLabel, recipientsFor, sendMailing, type GroupChoice } from "@/lib/mailing";
import { MAILING_GROUPS, isMailingGroup, splitMailingText } from "@/lib/mailing-text";
import { plural } from "@/lib/format";
import { sendTelegramMessage, telegramApi, type InlineButton } from "@/lib/telegram";

// Бот школы — служебный бот для команды (модуль автоматизации, урок 2).
// Отвечает только эксперту и кураторам, которые подключили Telegram в профиле сервиса.
// Всем остальным — одна фраза, что это служебный бот. Права проверяются на каждом сообщении.

type TgChat = { id: number; type: string };
type TgMessage = { message_id: number; chat: TgChat; text?: string };
export type TgUpdate = {
  update_id: number;
  message?: TgMessage;
  callback_query?: { id: string; data?: string; message?: TgMessage };
};

const STRANGER_TEXT =
  "Это служебный бот школы для команды. Чтобы подключиться, откройте профиль в сервисе и нажмите «Подключить Telegram».";

async function teamMember(chatId: string) {
  const user = await db.user.findUnique({
    where: { telegramChatId: chatId },
    select: { id: true, name: true, role: true, banned: true },
  });
  if (!user || user.banned || !(user.role === "admin" || user.role === "manager")) return null;
  return user;
}

async function setState(chatId: string, step: string, data: Record<string, unknown> = {}) {
  await db.telegramChatState.upsert({
    where: { chatId },
    create: { chatId, step, data: data as object },
    update: { step, data: data as object },
  });
}

async function clearState(chatId: string) {
  await db.telegramChatState.deleteMany({ where: { chatId } });
}

function menu(role: string): { text: string; buttons?: InlineButton[][] } {
  if (can(role, "mailings.manage")) {
    return {
      text:
        "Бот школы на связи.\n\nСюда приходят уведомления о новых заявках, записях и оплатах.\nЕщё здесь можно сделать рассылку — нажмите кнопку ниже.",
      buttons: [[{ text: "Новая рассылка", callback_data: "mail:new" }]],
    };
  }
  return { text: "Бот школы на связи.\n\nСюда приходят уведомления о заявках, которые назначены вам." };
}

// ─── Подключение по одноразовой ссылке ──────────────────────────────────

async function linkByCode(chatId: string, code: string): Promise<void> {
  const record = await db.telegramLinkCode.findUnique({
    where: { code },
    include: { user: { select: { id: true, name: true, role: true, banned: true } } },
  });
  const valid = record && !record.usedAt && record.expiresAt > new Date();
  if (!valid || record.user.banned) {
    await sendTelegramMessage(chatId, "Ссылка устарела или уже использована. Откройте профиль в сервисе и нажмите «Подключить Telegram» ещё раз.");
    return;
  }
  if (!(record.user.role === "admin" || record.user.role === "manager")) {
    await sendTelegramMessage(chatId, STRANGER_TEXT);
    return;
  }
  // Код срабатывает один раз; один чат — один сотрудник
  const used = await db.telegramLinkCode.updateMany({ where: { code, usedAt: null }, data: { usedAt: new Date() } });
  if (used.count === 0) return;
  await db.$transaction([
    db.user.updateMany({ where: { telegramChatId: chatId, NOT: { id: record.user.id } }, data: { telegramChatId: null, telegramLinkedAt: null } }),
    db.user.update({ where: { id: record.user.id }, data: { telegramChatId: chatId, telegramLinkedAt: new Date() } }),
  ]);
  await logAction({ userId: record.user.id, action: "telegram.linked", entity: "user", entityId: record.user.id });
  const first = record.user.name.split(/\s+/)[0];
  const m = menu(record.user.role);
  await sendTelegramMessage(chatId, `Здравствуйте, ${first}! Telegram подключён.\n\n${m.text}`, m.buttons);
}

// ─── Рассылка ───────────────────────────────────────────────────────────

async function showGroups(chatId: string) {
  const keys = ["all_students", "leads_unpaid", "bookings_tomorrow"] as const;
  const counts = await Promise.all(keys.map((key) => recipientsFor({ key }).then((r) => r.length)));
  const buttons: InlineButton[][] = keys.map((key, i) => [{ text: `${MAILING_GROUPS[key]} — ${counts[i]}`, callback_data: `mail:group:${key}` }]);
  buttons.splice(1, 0, [{ text: `${MAILING_GROUPS.course_students}…`, callback_data: "mail:courses" }]);
  buttons.push([{ text: "Отмена", callback_data: "mail:stop" }]);
  await sendTelegramMessage(chatId, "Кому отправить рассылку? Цифра — сколько человек получат письмо.", buttons);
}

async function showCourses(chatId: string) {
  const courses = await db.course.findMany({ orderBy: { title: "asc" }, take: 20, select: { id: true, title: true } });
  if (courses.length === 0) {
    await sendTelegramMessage(chatId, "Курсов пока нет.");
    return;
  }
  const counts = await Promise.all(courses.map((c) => recipientsFor({ key: "course_students", courseId: c.id }).then((r) => r.length)));
  const buttons: InlineButton[][] = courses.map((c, i) => [{ text: `${c.title} — ${counts[i]}`, callback_data: `mail:course:${c.id}` }]);
  buttons.push([{ text: "Назад", callback_data: "mail:new" }]);
  await sendTelegramMessage(chatId, "Ученикам какого курса?", buttons);
}

async function askText(chatId: string, choice: GroupChoice) {
  const [label, recipients] = await Promise.all([groupLabel(choice), recipientsFor(choice)]);
  if (recipients.length === 0) {
    await sendTelegramMessage(chatId, `В группе «${label}» сейчас никого нет — отправлять некому.`, [[{ text: "Выбрать другую группу", callback_data: "mail:new" }]]);
    return;
  }
  await setState(chatId, "mail_text", { key: choice.key, courseId: choice.courseId ?? null });
  await sendTelegramMessage(
    chatId,
    `Группа: ${label} — ${recipients.length} ${plural(recipients.length, ["человек", "человека", "человек"])}.\n\nНапишите письмо одним сообщением.\nПервая строка — тема письма, ниже — текст.\n\nПередумали — /cancel`,
  );
}

async function createDraft(chatId: string, authorId: string, choice: GroupChoice, raw: string) {
  const parts = splitMailingText(raw);
  if (!parts) {
    await sendTelegramMessage(chatId, "Письмо пустое. Напишите тему в первой строке и текст ниже.");
    return;
  }
  const [label, recipients] = await Promise.all([groupLabel(choice), recipientsFor(choice)]);
  const mailing = await db.mailing.create({
    data: {
      authorId,
      groupKey: choice.key,
      groupLabel: label,
      courseId: choice.courseId ?? null,
      subject: parts.subject,
      body: parts.body,
      total: recipients.length,
    },
  });
  await clearState(chatId);
  const demoNote =
    mailMode() === "demo" ? "\n\nПочта ещё не подключена: письма пройдут в учебном режиме и настоящим людям не уйдут." : "";
  await sendTelegramMessage(
    chatId,
    `Проверьте рассылку.\n\nКому: ${label} — ${recipients.length} ${plural(recipients.length, ["человек", "человека", "человек"])}\nТема: ${parts.subject}\n\n${parts.body}${demoNote}`,
    [[
      { text: `Отправить (${recipients.length})`, callback_data: `mail:send:${mailing.id}` },
      { text: "Отмена", callback_data: `mail:cancel:${mailing.id}` },
    ]],
  );
}

async function onCallback(chatId: string, data: string, user: { id: string; role: string }) {
  if (!data.startsWith("mail:")) return;
  if (!can(user.role, "mailings.manage")) {
    await sendTelegramMessage(chatId, "Рассылки делает эксперт.");
    return;
  }
  const [, action, arg] = data.split(":");
  if (action === "new") return showGroups(chatId);
  if (action === "courses") return showCourses(chatId);
  if (action === "stop") {
    await clearState(chatId);
    await sendTelegramMessage(chatId, "Хорошо, рассылку не делаем.");
    return;
  }
  if (action === "group" && isMailingGroup(arg) && arg !== "course_students") return askText(chatId, { key: arg });
  if (action === "course" && arg) {
    const course = await db.course.findUnique({ where: { id: arg }, select: { id: true } });
    if (course) return askText(chatId, { key: "course_students", courseId: course.id });
    return;
  }
  if (action === "cancel" && arg) {
    const canceled = await db.mailing.updateMany({ where: { id: arg, status: "draft" }, data: { status: "canceled" } });
    await sendTelegramMessage(chatId, canceled.count ? "Рассылка отменена." : "Эту рассылку уже нельзя отменить.");
    return;
  }
  if (action === "send" && arg) {
    const draft = await db.mailing.findFirst({ where: { id: arg, status: "draft" }, select: { id: true } });
    if (!draft) {
      await sendTelegramMessage(chatId, "Эта рассылка уже отправлена или отменена.");
      return;
    }
    await sendTelegramMessage(chatId, "Отправляю…");
    const result = await sendMailing(arg, user.id);
    if (!result.ok) {
      await sendTelegramMessage(chatId, result.error);
      return;
    }
    const demo = result.demo ? " (учебная почта: настоящим людям письма не ушли)" : "";
    const failed = result.failed ? `\nНе удалось отправить: ${result.failed}.` : "";
    await sendTelegramMessage(chatId, `Готово! Отправлено писем: ${result.sent} из ${result.total}${demo}.${failed}\nИстория — в разделе «Рассылки».`);
  }
}

// ─── Входящие сообщения ─────────────────────────────────────────────────

export async function handleTeamUpdate(update: TgUpdate): Promise<void> {
  if (update.callback_query) {
    const cq = update.callback_query;
    await telegramApi("answerCallbackQuery", { callback_query_id: cq.id });
    const chat = cq.message?.chat;
    if (!chat || chat.type !== "private" || !cq.data) return;
    const chatId = String(chat.id);
    const user = await teamMember(chatId);
    if (!user) {
      await sendTelegramMessage(chatId, STRANGER_TEXT);
      return;
    }
    await onCallback(chatId, cq.data, user);
    return;
  }

  const message = update.message;
  if (!message || message.chat.type !== "private") return;
  const chatId = String(message.chat.id);
  const text = (message.text ?? "").trim();

  const start = text.match(/^\/start(?:\s+([A-Za-z0-9_-]{10,64}))?$/);
  if (start?.[1]) return linkByCode(chatId, start[1]);

  const user = await teamMember(chatId);
  if (!user) {
    await sendTelegramMessage(chatId, STRANGER_TEXT);
    return;
  }

  if (text === "/cancel") {
    await clearState(chatId);
    await sendTelegramMessage(chatId, "Отменено.");
    return;
  }

  const state = await db.telegramChatState.findUnique({ where: { chatId } });
  if (state?.step === "mail_text" && text && !text.startsWith("/") && can(user.role, "mailings.manage")) {
    const data = state.data as { key?: string; courseId?: string | null };
    if (isMailingGroup(data.key)) {
      await createDraft(chatId, user.id, { key: data.key, courseId: data.courseId }, text);
      return;
    }
  }

  const m = menu(user.role);
  await sendTelegramMessage(chatId, m.text, m.buttons);
}
