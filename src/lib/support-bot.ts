import "server-only";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { APP_NAME } from "@/lib/config";
import { siteUrl } from "@/lib/payments";
import { MAX_CLIENT_MESSAGE_LENGTH, MAX_CLIENT_MESSAGES_PER_HOUR } from "@/lib/sales-text";
import { answerStudent } from "@/lib/support-ai";
import { createQuestion, myBookingsText, myCoursesText, myPaymentsText } from "@/lib/support";
import { SUPPORT_BUTTONS, SUPPORT_KEYBOARD } from "@/lib/support-text";
import { supportBotToken, telegramApi } from "@/lib/telegram";
import type { TgUpdate } from "@/lib/team-bot";

// Бот поддержки — помощник учеников 24/7 (модуль автоматизации, урок 5).
// Ученик подключает его в личном кабинете («Мой кабинет» → «Помощник в Telegram»):
// так бот точно знает, кто пишет, и показывает только его курсы, записи и оплаты.
// Посторонним бот ничего не рассказывает. Права проверяются на каждом сообщении.
// При запуске — согласие на обработку данных, потом отдельный вопрос про рассылку:
// кто согласился, получает рассылки школы здесь, а не на почту. /stop — отписаться.

const BOT = "support";

type SupportMessage = { message_id: number; chat: { id: number; type: string }; text?: string };
type SupportUpdate = TgUpdate & {
  message?: SupportMessage;
  my_chat_member?: { chat: { id: number; type: string }; new_chat_member?: { status?: string } };
};

async function send(chatId: string, text: string, markup?: object): Promise<boolean> {
  const result = await telegramApi(
    "sendMessage",
    { chat_id: chatId, text, disable_web_page_preview: true, ...(markup && { reply_markup: markup }) },
    10_000,
    supportBotToken(),
  );
  return result !== null;
}

const STRANGER_TEXT = () =>
  `Это помощник для учеников школы «${APP_NAME}». Чтобы подключить его, войдите в личный кабинет на сайте и нажмите «Подключить помощника»: ${siteUrl("/learn")}`;

/** Подключённый ученик: бот, человек не заблокирован и всё ещё ученик. */
async function student(chatId: string) {
  const contact = await db.botContact.findUnique({
    where: { bot_chatId: { bot: BOT, chatId } },
    include: { user: { select: { id: true, name: true, role: true, banned: true } } },
  });
  if (!contact?.user || contact.user.banned || contact.user.role !== "client") return null;
  return { ...contact, userId: contact.user.id, user: contact.user };
}

async function botSay(contactId: string, chatId: string, text: string, markup?: object) {
  await send(chatId, text, markup);
  await db.botMessage.create({ data: { contactId, role: "bot", text: text.slice(0, MAX_CLIENT_MESSAGE_LENGTH) } });
}

/** Подключение по одноразовой ссылке из личного кабинета. */
async function linkByCode(chatId: string, code: string, from?: { username?: string }) {
  const record = await db.telegramLinkCode.findUnique({
    where: { code },
    include: { user: { select: { id: true, name: true, role: true, banned: true } } },
  });
  const valid = record && record.purpose === "support" && !record.usedAt && record.expiresAt > new Date();
  if (!valid || record.user.banned || record.user.role !== "client") {
    await send(chatId, `Ссылка устарела или уже использована. Откройте личный кабинет и нажмите «Подключить помощника» ещё раз: ${siteUrl("/learn")}`);
    return;
  }
  const used = await db.telegramLinkCode.updateMany({ where: { code, usedAt: null }, data: { usedAt: new Date() } });
  if (used.count === 0) return;
  // Один ученик — один чат с помощником
  await db.botContact.deleteMany({ where: { bot: BOT, userId: record.user.id, NOT: { chatId } } });
  const contact = await db.botContact.upsert({
    where: { bot_chatId: { bot: BOT, chatId } },
    // Согласия спрашиваем заново: до «Согласен» бот ничего не рассказывает и переписку не сохраняет
    create: { bot: BOT, chatId, userId: record.user.id, name: record.user.name, username: from?.username ?? null },
    update: { userId: record.user.id, name: record.user.name, consentAt: null, mailingConsentAt: null, blocked: false, mode: "ai" },
  });
  await logAction({ userId: record.user.id, action: "support.linked", entity: "user", entityId: record.user.id });
  await askConsent(chatId, contact.name);
}

async function askConsent(chatId: string, name: string) {
  const first = name.split(/\s+/)[0];
  await send(
    chatId,
    `Здравствуйте${first ? `, ${first}` : ""}! Я помощник школы «${APP_NAME}» — отвечаю круглосуточно про ваши курсы, записи и оплаты.\n\n` +
      "Чтобы начать, нужно ваше согласие на обработку персональных данных: имени, сообщений в этом чате и данных об учёбе.\n\n" +
      `Политика обработки данных: ${siteUrl("/privacy")}`,
    { inline_keyboard: [[{ text: "Согласен", callback_data: "consent:yes" }]] },
  );
}

async function welcome(contactId: string, chatId: string) {
  await botSay(
    contactId,
    chatId,
    "Спросите про свои курсы, записи и оплаты или задайте любой вопрос об учёбе. На что не отвечу сам — передам куратору, и его ответ придёт сюда.",
    SUPPORT_KEYBOARD,
  );
}

export async function handleSupportUpdate(update: SupportUpdate): Promise<void> {
  if (update.my_chat_member) {
    const status = update.my_chat_member.new_chat_member?.status;
    if (status === "kicked" || status === "member") {
      await db.botContact.updateMany({ where: { bot: BOT, chatId: String(update.my_chat_member.chat.id) }, data: { blocked: status === "kicked" } });
    }
    return;
  }
  if (update.callback_query) {
    const cq = update.callback_query as { id: string; data?: string; message?: SupportMessage };
    await telegramApi("answerCallbackQuery", { callback_query_id: cq.id }, 10_000, supportBotToken());
    const chat = cq.message?.chat;
    if (!chat || chat.type !== "private") return;
    const chatId = String(chat.id);
    const contact = await student(chatId);
    if (!contact) return void (await send(chatId, STRANGER_TEXT()));
    if (cq.data === "consent:yes") {
      await db.botContact.update({ where: { id: contact.id }, data: { consentAt: new Date() } });
      await send(
        chatId,
        "Спасибо! И ещё вопрос: присылать сюда новости школы, напоминания и новые уроки? Тогда они будут приходить в Telegram, а не на почту. Отписаться — командой /stop.",
        {
          inline_keyboard: [
            [{ text: "Да, присылать сюда", callback_data: "mailing:yes" }],
            [{ text: "Нет, спасибо", callback_data: "mailing:no" }],
          ],
        },
      );
      return;
    }
    if (!contact.consentAt) return askConsent(chatId, contact.name);
    if (cq.data === "mailing:yes" || cq.data === "mailing:no") {
      await db.botContact.update({ where: { id: contact.id }, data: { mailingConsentAt: cq.data === "mailing:yes" ? new Date() : null } });
      return welcome(contact.id, chatId);
    }
    return;
  }

  const message = update.message;
  if (!message || message.chat.type !== "private") return;
  const chatId = String(message.chat.id);
  const text = (message.text ?? "").trim();

  const start = text.match(/^\/start(?:\s+([A-Za-z0-9_-]{10,64}))?$/);
  if (start?.[1]) return linkByCode(chatId, start[1], (message as { from?: { username?: string } }).from);

  const contact = await student(chatId);
  if (!contact) {
    await send(chatId, STRANGER_TEXT());
    return;
  }
  // До согласия ничего не сохраняем и не отвечаем по существу
  if (!contact.consentAt) return askConsent(chatId, contact.name);
  if (text === "/stop") {
    await db.botContact.update({ where: { id: contact.id }, data: { mailingConsentAt: null } });
    await send(chatId, "Больше не будем присылать сюда рассылки — они будут приходить на почту. Передумаете — напишите /subscribe.");
    return;
  }
  if (text === "/subscribe") {
    await db.botContact.update({ where: { id: contact.id }, data: { mailingConsentAt: new Date() } });
    await send(chatId, "Рассылки школы будут приходить сюда. Отписаться — /stop.");
    return;
  }
  if (!text) {
    await send(chatId, "Я понимаю только текст. Напишите вопрос словами.");
    return;
  }
  if (text.startsWith("/")) {
    await send(chatId, "Задайте вопрос или нажмите кнопку внизу.", SUPPORT_KEYBOARD);
    return;
  }

  const clean = text.slice(0, MAX_CLIENT_MESSAGE_LENGTH);
  await db.botMessage.create({ data: { contactId: contact.id, role: "client", text: clean } });
  await db.botContact.update({ where: { id: contact.id }, data: { lastMessageAt: new Date() } });

  // Ученик нажал «Вопрос куратору» — следующее сообщение уходит куратору целиком
  if (contact.mode === "await_question") {
    await db.botContact.update({ where: { id: contact.id }, data: { mode: "ai" } });
    await createQuestion(contact.userId, clean, "question");
    await botSay(contact.id, chatId, "Передал вопрос куратору — ответ придёт сюда.", SUPPORT_KEYBOARD);
    return;
  }

  if (text === SUPPORT_BUTTONS.courses) return botSay(contact.id, chatId, await myCoursesText(contact.userId));
  if (text === SUPPORT_BUTTONS.booking) return botSay(contact.id, chatId, await myBookingsText(contact.userId));
  if (text === SUPPORT_BUTTONS.payments) return botSay(contact.id, chatId, await myPaymentsText(contact.userId));
  if (text === SUPPORT_BUTTONS.curator) {
    await db.botContact.update({ where: { id: contact.id }, data: { mode: "await_question" } });
    await botSay(contact.id, chatId, "Напишите вопрос одним сообщением — я передам его куратору.");
    return;
  }

  // Защита от расходов: слишком много вопросов за час — передаём куратору
  const recent = await db.botMessage.count({
    where: { contactId: contact.id, role: "client", createdAt: { gte: new Date(Date.now() - 3_600_000) } },
  });
  if (recent > MAX_CLIENT_MESSAGES_PER_HOUR) {
    await createQuestion(contact.userId, clean, "question");
    await botSay(contact.id, chatId, "Вопросов много — передал этот куратору, ответ придёт сюда.");
    return;
  }

  await telegramApi("sendChatAction", { chat_id: chatId, action: "typing" }, 10_000, supportBotToken());
  const reply = await answerStudent(contact, clean);
  if (!reply) {
    await createQuestion(contact.userId, clean, "question");
    await botSay(contact.id, chatId, "Сейчас не получается ответить — передал вопрос куратору, ответ придёт сюда.");
    return;
  }
  await botSay(contact.id, chatId, reply.text || "Передал вопрос куратору — ответ придёт сюда.", SUPPORT_KEYBOARD);
}
