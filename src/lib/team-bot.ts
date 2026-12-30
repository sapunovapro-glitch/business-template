import "server-only";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { can } from "@/lib/roles";
import { groupLabel, recipientsFor, sendMailing, type GroupChoice } from "@/lib/mailing";
import { MAILING_GROUPS, isMailingGroup, splitMailingText } from "@/lib/mailing-text";
import { plural } from "@/lib/format";
import { sendTelegramMessage, telegramApi, type InlineButton } from "@/lib/telegram";
import { draftLeadReply, draftMailingFromRequest } from "@/lib/ai-assistant";
import { aiMode } from "@/lib/ai";
import { APP_NAME } from "@/lib/config";
import { mailMode, sendMail } from "@/lib/mail";
import { expertReply, returnToAi } from "@/lib/sales-bot";
import { answerQuestion } from "@/lib/support";
import { sendReport } from "@/lib/reports";
import { runMarketReport } from "@/lib/market";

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
        "Бот школы на связи.\n\nСюда приходят уведомления о новых заявках, записях и оплатах.\n\nРассылку можно сделать кнопкой ниже — или просто напишите, кому и о чём, например:\n«Напомни про старт курса в понедельник тем, кто оставил заявку и не оплатил».",
      buttons: [
        [{ text: "Новая рассылка", callback_data: "mail:new" }],
        // Урок 6: сводка по кнопке
        [
          { text: "Сводка сейчас", callback_data: "report:daily" },
          { text: "Отчёт за неделю", callback_data: "report:weekly" },
        ],
        // Урок 7
        [{ text: "Отчёт о конкурентах", callback_data: "report:market" }],
      ],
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
  // Урок 5: ссылки для бота поддержки сюда не подходят
  const valid = record && record.purpose === "team" && !record.usedAt && record.expiresAt > new Date();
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
  const keys = ["all_students", "leads_unpaid", "bookings_tomorrow", "telegram_subscribers"] as const;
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
  await clearState(chatId);
  await showDraft(chatId, authorId, choice, parts);
}

/** Черновик рассылки: показать, кому и что уйдёт, и кнопки. redo — кнопка «Переписать» (урок 3). */
async function showDraft(
  chatId: string,
  authorId: string,
  choice: GroupChoice,
  parts: { subject: string; body: string },
  redo = false,
) {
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
  const demoNote =
    choice.key === "telegram_subscribers"
      ? "\n\nУйдёт сообщением в бот продаж."
      : mailMode() === "demo"
        ? "\n\nПочта ещё не подключена: письма пройдут в учебном режиме и настоящим людям не уйдут."
        : "";
  await sendTelegramMessage(
    chatId,
    `Проверьте рассылку.\n\nКому: ${label} — ${recipients.length} ${plural(recipients.length, ["человек", "человека", "человек"])}\nТема: ${parts.subject}\n\n${parts.body}${demoNote}`,
    [
      [{ text: `Отправить (${recipients.length})`, callback_data: `mail:send:${mailing.id}` }],
      [
        ...(redo ? [{ text: "Переписать", callback_data: `mail:redo:${mailing.id}` }] : []),
        { text: "Отмена", callback_data: `mail:cancel:${mailing.id}` },
      ],
    ],
  );
}

// ─── Урок 3: рассылка одной фразой ──────────────────────────────────────

async function aiMailing(chatId: string, authorId: string, request: string, previous?: { subject: string; body: string }) {
  if (aiMode() === "off") {
    await sendTelegramMessage(chatId, "ИИ не подключён. Рассылку можно сделать кнопкой «Новая рассылка».", [[{ text: "Новая рассылка", callback_data: "mail:new" }]]);
    return;
  }
  await telegramApi("sendChatAction", { chat_id: chatId, action: "typing" });
  const result = await draftMailingFromRequest(request, authorId, previous);
  if (!result.ok) {
    await sendTelegramMessage(chatId, result.error);
    return;
  }
  await setState(chatId, "mail_ai", { request });
  await showDraft(chatId, authorId, result.draft.choice, { subject: result.draft.subject, body: result.draft.body }, true);
}

async function redoMailing(chatId: string, authorId: string, mailingId: string) {
  const state = await db.telegramChatState.findUnique({ where: { chatId } });
  const request = (state?.data as { request?: string } | undefined)?.request;
  const old = await db.mailing.findFirst({ where: { id: mailingId, status: "draft" } });
  if (!request || !old) {
    await sendTelegramMessage(chatId, "Этот черновик уже не изменить. Напишите просьбу заново.");
    return;
  }
  await db.mailing.updateMany({ where: { id: old.id, status: "draft" }, data: { status: "canceled" } });
  await aiMailing(chatId, authorId, request, { subject: old.subject, body: old.body });
}

// ─── Урок 3: ответ на заявку ────────────────────────────────────────────

/** Эксперт отвечает на любую заявку, куратор — только на свою. */
async function visibleLead(leadId: string, user: { id: string; role: string }) {
  return db.lead.findFirst({
    where: { id: leadId, ...(can(user.role, "leads.view_all") ? {} : { assigneeId: user.id }) },
    select: { id: true, name: true, email: true, status: true },
  });
}

async function prepareLeadReply(chatId: string, user: { id: string; role: string }, leadId: string, previous?: string) {
  const lead = await visibleLead(leadId, user);
  if (!lead) {
    await sendTelegramMessage(chatId, "Заявка не найдена.");
    return;
  }
  if (aiMode() === "off") {
    await sendTelegramMessage(chatId, "ИИ не подключён — ответьте клиенту сами.");
    return;
  }
  await telegramApi("sendChatAction", { chat_id: chatId, action: "typing" });
  const result = await draftLeadReply(lead.id, user.id, previous);
  if (!result.ok) {
    await sendTelegramMessage(chatId, result.error);
    return;
  }
  await setState(chatId, "lead_reply", { leadId: lead.id, text: result.text });
  const first = lead.name.split(/\s+/)[0];
  const how = lead.email ? `Уйдёт письмом на почту из заявки.` : "У заявки нет почты — скопируйте текст и отправьте клиенту сами.";
  await sendTelegramMessage(chatId, `Ответ для ${lead.name}:\n\nЗдравствуйте, ${first}!\n\n${result.text}\n\n${how}`, [
    [...(lead.email ? [{ text: "Отправить письмо", callback_data: "lead:send" }] : []), { text: "Переписать", callback_data: "lead:redo" }],
    [{ text: "Отмена", callback_data: "lead:stop" }],
  ]);
}

async function sendLeadReply(chatId: string, user: { id: string; role: string }) {
  const state = await db.telegramChatState.findUnique({ where: { chatId } });
  const data = state?.step === "lead_reply" ? (state.data as { leadId?: string; text?: string }) : null;
  if (!data?.leadId || !data.text) {
    await sendTelegramMessage(chatId, "Этот ответ уже отправлен или отменён.");
    return;
  }
  const lead = await visibleLead(data.leadId, user);
  if (!lead?.email) {
    await sendTelegramMessage(chatId, "Заявка не найдена или у неё нет почты.");
    return;
  }
  // Сначала убираем черновик: второе нажатие не отправит письмо ещё раз
  await clearState(chatId);
  const first = lead.name.split(/\s+/)[0];
  const ok = await sendMail({
    to: lead.email,
    subject: `Ответ на вашу заявку — ${APP_NAME}`,
    text: `Здравствуйте, ${first}!\n\n${data.text}\n\n— ${APP_NAME}`,
  });
  if (!ok) {
    await sendTelegramMessage(chatId, "Письмо не отправилось. Проверьте настройки почты.");
    return;
  }
  await db.leadComment.create({ data: { leadId: lead.id, authorId: user.id, text: `Ответ отправлен на почту:\n${data.text}` } });
  await logAction({ userId: user.id, action: "lead.replied", entity: "lead", entityId: lead.id });
  const demo = mailMode() === "demo" ? " (учебная почта: клиенту письмо не ушло)" : "";
  await sendTelegramMessage(chatId, `Ответ отправлен${demo}. Он сохранён в истории заявки.`);
}

// ─── Урок 4: эксперт отвечает клиенту из бота продаж ────────────────────

/** Переписку видит эксперт и куратор, которому назначена заявка этого клиента. */
async function visibleContact(user: { id: string; role: string }, contactId: string) {
  if (!can(user.role, "chats.view")) return null;
  return db.botContact.findFirst({
    where: { id: contactId, ...(can(user.role, "leads.view_all") ? {} : { lead: { assigneeId: user.id } }) },
    select: { id: true, name: true, mode: true },
  });
}

async function onSalesCallback(chatId: string, data: string, user: { id: string; role: string }) {
  const [, action, contactId] = data.split(":");
  const contact = contactId ? await visibleContact(user, contactId) : null;
  if (!contact) {
    await sendTelegramMessage(chatId, "Эта переписка вам не назначена или уже удалена.");
    return;
  }
  if (action === "reply") {
    await setState(chatId, "sales_reply", { contactId: contact.id });
    await sendTelegramMessage(
      chatId,
      `Напишите ответ для ${contact.name || "клиента"} одним сообщением — бот продаж перешлёт его от имени школы.\nПока отвечаете вы, ИИ молчит.\n\nПередумали — /cancel`,
    );
    return;
  }
  if (action === "ai") {
    await returnToAi(contact.id);
    await sendTelegramMessage(chatId, `Готово: ${contact.name || "клиенту"} снова отвечает ИИ.`);
  }
}

async function onSalesReplyText(chatId: string, user: { id: string; role: string }, contactId: string, text: string) {
  await clearState(chatId);
  const contact = await visibleContact(user, contactId);
  if (!contact) {
    await sendTelegramMessage(chatId, "Эта переписка вам не назначена или уже удалена.");
    return;
  }
  await db.botContact.update({ where: { id: contact.id }, data: { mode: "expert" } });
  const ok = await expertReply(contact.id, user.id, text.slice(0, 3000));
  await sendTelegramMessage(
    chatId,
    ok ? "Отправлено клиенту. Его ответ придёт сюда." : "Не получилось отправить: клиент остановил бота или бот продаж не подключён.",
    [[{ text: "Ответить ещё", callback_data: `sales:reply:${contact.id}` }], [{ text: "Вернуть ИИ", callback_data: `sales:ai:${contact.id}` }]],
  );
}

// ─── Урок 5: куратор отвечает ученику из бота поддержки ─────────────────

async function onSupportCallback(chatId: string, data: string, user: { id: string; role: string }) {
  const questionId = data.split(":")[2];
  if (!can(user.role, "questions.view") || !questionId) return;
  const question = await db.supportQuestion.findUnique({ where: { id: questionId }, include: { user: { select: { name: true } } } });
  if (!question || question.status !== "open") {
    await sendTelegramMessage(chatId, "На этот вопрос уже ответили.");
    return;
  }
  await setState(chatId, "support_reply", { questionId: question.id });
  await sendTelegramMessage(
    chatId,
    `Вопрос от ${question.user.name}:\n«${question.text.slice(0, 1000)}»\n\nНапишите ответ одним сообщением — он придёт ученику в бот поддержки и появится в его личном кабинете.\n\nПередумали — /cancel`,
  );
}

async function onSupportReplyText(chatId: string, user: { id: string; role: string }, questionId: string, text: string) {
  await clearState(chatId);
  if (!can(user.role, "questions.view")) return;
  const result = await answerQuestion(questionId, user.id, text);
  if (!result.ok) {
    await sendTelegramMessage(chatId, result.error);
    return;
  }
  await sendTelegramMessage(
    chatId,
    result.delivered ? "Ответ отправлен ученику в Telegram и сохранён в его кабинете." : "Ответ сохранён — ученик увидит его в личном кабинете (бот поддержки у него не подключён).",
  );
}

/** Урок 5: в обычной рассылке часть учеников могла получить её в Telegram — показываем сколько. */
function choiceIsEmail(result: { telegram?: number; sent: number }): boolean {
  return Boolean(result.telegram) && result.telegram !== result.sent;
}

async function onCallback(chatId: string, data: string, user: { id: string; role: string }) {
  if (data === "report:market") {
    if (!can(user.role, "competitors.manage")) return;
    if ((await db.competitor.count()) === 0) {
      await sendTelegramMessage(chatId, "Конкуренты ещё не добавлены: откройте в сервисе раздел «Конкуренты».");
      return;
    }
    await sendTelegramMessage(chatId, "Открываю страницы конкурентов и смотрю вопросы аудитории — это займёт до минуты…");
    await runMarketReport({ onlyChatId: chatId, actorId: user.id });
    return;
  }
  if (data === "report:daily" || data === "report:weekly") {
    if (!can(user.role, "reports.manage")) return;
    await sendTelegramMessage(chatId, "Считаю цифры…");
    await sendReport(data === "report:daily" ? "daily" : "weekly", { onlyChatId: chatId, actorId: user.id });
    return;
  }
  if (data.startsWith("support:")) return onSupportCallback(chatId, data, user);
  if (data.startsWith("sales:")) return onSalesCallback(chatId, data, user);
  if (data.startsWith("lead:")) {
    const [, action, arg] = data.split(":");
    if (action === "reply" && arg) return prepareLeadReply(chatId, user, arg);
    if (action === "send") return sendLeadReply(chatId, user);
    if (action === "redo") {
      const state = await db.telegramChatState.findUnique({ where: { chatId } });
      const d = state?.step === "lead_reply" ? (state.data as { leadId?: string; text?: string }) : null;
      if (d?.leadId) return prepareLeadReply(chatId, user, d.leadId, d.text);
      await sendTelegramMessage(chatId, "Этот ответ уже отправлен или отменён.");
      return;
    }
    if (action === "stop") {
      await clearState(chatId);
      await sendTelegramMessage(chatId, "Хорошо, не отправляем.");
    }
    return;
  }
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
  if (action === "redo" && arg) return redoMailing(chatId, user.id, arg);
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
    const inTelegram = result.telegram && choiceIsEmail(result) ? `\nИз них в Telegram: ${result.telegram}.` : "";
    await sendTelegramMessage(chatId, `Готово! Отправлено: ${result.sent} из ${result.total}${demo}.${failed}${inTelegram}\nИстория — в разделе «Рассылки».`);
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
  if (state?.step === "support_reply" && text && !text.startsWith("/")) {
    const data = state.data as { questionId?: string };
    if (data.questionId) return onSupportReplyText(chatId, user, data.questionId, text);
  }
  if (state?.step === "sales_reply" && text && !text.startsWith("/")) {
    const data = state.data as { contactId?: string };
    if (data.contactId) return onSalesReplyText(chatId, user, data.contactId, text);
  }
  if (state?.step === "mail_text" && text && !text.startsWith("/") && can(user.role, "mailings.manage")) {
    const data = state.data as { key?: string; courseId?: string | null };
    if (isMailingGroup(data.key)) {
      await createDraft(chatId, user.id, { key: data.key, courseId: data.courseId }, text);
      return;
    }
  }

  // Урок 3: эксперт пишет обычными словами — ИИ готовит рассылку
  if (text && !text.startsWith("/") && can(user.role, "mailings.manage")) {
    await aiMailing(chatId, user.id, text.slice(0, 1000));
    return;
  }

  const m = menu(user.role);
  await sendTelegramMessage(chatId, m.text, m.buttons);
}
