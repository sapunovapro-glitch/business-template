import "server-only";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { APP_NAME } from "@/lib/config";
import { formatMoney } from "@/lib/format";
import { normalizePhone } from "@/lib/leads";
import { siteUrl } from "@/lib/payments";
import { answerClient, type SalesReply } from "@/lib/sales-ai";
import {
  MAX_CLIENT_MESSAGE_LENGTH,
  MAX_CLIENT_MESSAGES_PER_HOUR,
  SALES_BUTTONS,
  SALES_KEYBOARD,
} from "@/lib/sales-text";
import { notifyTelegram, salesBotToken, telegramApi, type InlineButton } from "@/lib/telegram";
import type { TgUpdate } from "@/lib/team-bot";

// Бот продаж — бот для клиентов (модуль автоматизации, урок 4).
// 1) Сначала согласие на обработку персональных данных — до него ничего не сохраняем.
// 2) Отдельно спрашиваем согласие на рассылку (по умолчанию — нет).
// 3) Дальше ИИ отвечает на вопросы о курсах, принимает телефон, даёт ссылку на оплату
//    и зовёт эксперта. Эксперт отвечает клиенту прямо из бота школы.
// Всё, что человек пишет, сохраняется в «Диалогах» — эксперт видит переписку в сервисе.

const BOT = "sales";

type TgUser = { id: number; first_name?: string; last_name?: string; username?: string };
type SalesMessage = {
  message_id: number;
  chat: { id: number; type: string };
  from?: TgUser;
  text?: string;
  contact?: { phone_number: string; user_id?: number; first_name?: string };
};
type SalesUpdate = TgUpdate & {
  message?: SalesMessage;
  callback_query?: { id: string; data?: string; from?: TgUser; message?: SalesMessage };
  my_chat_member?: { chat: { id: number; type: string }; new_chat_member?: { status?: string } };
};

async function send(chatId: string, text: string, markup?: object): Promise<boolean> {
  const result = await telegramApi(
    "sendMessage",
    { chat_id: chatId, text, disable_web_page_preview: true, ...(markup && { reply_markup: markup }) },
    10_000,
    salesBotToken(),
  );
  return result !== null;
}

const inline = (buttons: InlineButton[][]) => ({ inline_keyboard: buttons });

async function findContact(chatId: string) {
  return db.botContact.findUnique({ where: { bot_chatId: { bot: BOT, chatId } } });
}

async function saveMessage(contactId: string, role: "client" | "bot" | "expert", text: string) {
  await db.botMessage.create({ data: { contactId, role, text: text.slice(0, MAX_CLIENT_MESSAGE_LENGTH) } });
  if (role === "client") await db.botContact.update({ where: { id: contactId }, data: { lastMessageAt: new Date() } });
}

/** Ответ бота: отправить и записать в переписку. */
async function botSay(contactId: string, chatId: string, text: string, markup?: object) {
  await send(chatId, text, markup);
  await saveMessage(contactId, "bot", text);
}

// ─── Согласия ───────────────────────────────────────────────────────────

async function askConsent(chatId: string, name: string) {
  const hello = name ? `Здравствуйте, ${name}!` : "Здравствуйте!";
  await send(
    chatId,
    `${hello} Я бот школы «${APP_NAME}». Расскажу о курсах, отвечу на вопросы и позову эксперта, если нужно.\n\n` +
      "Чтобы продолжить, нужно ваше согласие на обработку персональных данных: имени из Telegram, сообщений в этом чате и телефона или почты, если вы их оставите.\n\n" +
      `Политика обработки данных: ${siteUrl("/privacy")}`,
    inline([[{ text: "Согласен", callback_data: "consent:yes" }]]),
  );
}

async function askMailingConsent(chatId: string) {
  await send(
    chatId,
    "Спасибо! И ещё один вопрос: присылать вам новости школы и полезные материалы? Отписаться можно в любой момент командой /stop.",
    inline([[{ text: "Да, присылать", callback_data: "mailing:yes" }], [{ text: "Нет, спасибо", callback_data: "mailing:no" }]]),
  );
}

async function welcome(contactId: string, chatId: string) {
  await botSay(
    contactId,
    chatId,
    "Спрашивайте что угодно о курсах — отвечу сразу. Например: «Сколько стоит курс?» или «Подойдёт ли он новичку?»\n\nКнопки внизу: курсы, оставить телефон, позвать эксперта.",
    SALES_KEYBOARD,
  );
}

// ─── Кнопки меню ────────────────────────────────────────────────────────

async function showCourses(contactId: string, chatId: string) {
  const courses = await db.course.findMany({
    where: { published: true },
    orderBy: { title: "asc" },
    take: 10,
    select: { id: true, title: true, price: true },
  });
  if (courses.length === 0) {
    await botSay(contactId, chatId, "Курсы скоро появятся. Спросите эксперта — нажмите «Позвать эксперта».");
    return;
  }
  const list = courses.map((c) => `• ${c.title} — ${formatMoney(c.price.toNumber())}`).join("\n");
  await botSay(
    contactId,
    chatId,
    `Наши курсы:\n${list}\n\nСпросите о любом — расскажу подробнее.`,
    inline(courses.map((c) => [{ text: c.title, url: siteUrl(`/catalog/${c.id}`) }])),
  );
}

async function showDocs(contactId: string, chatId: string) {
  await botSay(
    contactId,
    chatId,
    `Документы школы:\nПолитика обработки персональных данных: ${siteUrl("/privacy")}\nДоговор-оферта: ${siteUrl("/offer")}\n\nОтписаться от новостей — /stop. Удалить свои данные — кнопка «${SALES_BUTTONS.forget}».`,
  );
}

/** Человек сам удаляет свои данные: переписку, согласия и заявку из Telegram, если она ещё не оплачена. */
async function forgetContact(chatId: string) {
  const contact = await findContact(chatId);
  if (!contact) {
    await send(chatId, "Данных о вас у нас нет.", { remove_keyboard: true });
    return;
  }
  if (contact.leadId) {
    await db.lead.deleteMany({ where: { id: contact.leadId, source: "telegram", status: { not: "paid" } } });
  }
  await db.botContact.delete({ where: { id: contact.id } });
  await logAction({ action: "bot.data_deleted", entity: "bot_contact", entityId: contact.id, details: { bot: "продаж" } });
  await send(chatId, "Готово: переписка, контакты и согласия удалены. Захотите вернуться — нажмите /start.", { remove_keyboard: true });
}

// ─── Эксперт ────────────────────────────────────────────────────────────

/** Позвать эксперта: бот замолкает, эксперту в бот школы приходит переписка и кнопка «Ответить». */
export async function handOff(contactId: string, reason: string) {
  const contact = await db.botContact.update({
    where: { id: contactId },
    data: { mode: "expert" },
    include: { lead: { select: { assigneeId: true } } },
  });
  const last = await db.botMessage.findMany({ where: { contactId }, orderBy: { createdAt: "desc" }, take: 6 });
  const dialog = last
    .reverse()
    .map((m) => `${m.role === "client" ? "Клиент" : m.role === "bot" ? "Бот" : "Эксперт"}: ${m.text.slice(0, 300)}`)
    .join("\n");
  await notifyTelegram(
    `Клиент зовёт эксперта (бот продаж): ${contact.name || "без имени"}${contact.phone ? `, +${contact.phone}` : ""}\nЧто нужно: ${reason}\n\n${dialog}\n\nПереписка целиком: ${siteUrl(`/chats?id=${contact.id}`)}`,
    { alsoUserIds: [contact.lead?.assigneeId], buttons: expertButtons(contact.id) },
  );
}

export function expertButtons(contactId: string): InlineButton[][] {
  return [[{ text: "Ответить клиенту", callback_data: `sales:reply:${contactId}` }], [{ text: "Вернуть ИИ", callback_data: `sales:ai:${contactId}` }]];
}

/** Ответ эксперта клиенту — из бота школы через бота продаж. */
export async function expertReply(contactId: string, expertId: string, text: string): Promise<boolean> {
  const contact = await db.botContact.findUnique({ where: { id: contactId } });
  if (!contact || contact.blocked) return false;
  const ok = await send(contact.chatId, text);
  if (!ok) return false;
  await saveMessage(contact.id, "expert", text);
  await logAction({ userId: expertId, action: "bot.expert_replied", entity: "bot_contact", entityId: contact.id });
  return true;
}

export async function returnToAi(contactId: string): Promise<boolean> {
  const updated = await db.botContact.updateMany({ where: { id: contactId }, data: { mode: "ai" } });
  return updated.count > 0;
}

// ─── Телефон → заявка ───────────────────────────────────────────────────

async function saveContactPhone(contact: { id: string; name: string; leadId: string | null; email: string | null }, chatId: string, rawPhone: string) {
  const phone = normalizePhone(rawPhone);
  if (!phone) {
    await botSay(contact.id, chatId, "Не получилось прочитать номер. Нажмите кнопку «Оставить телефон» ещё раз.");
    return;
  }
  let leadId = contact.leadId;
  let isNew = false;
  if (!leadId) {
    // Уже есть заявка с этим телефоном (например, с сайта) — не создаём дубль
    const existing = await db.lead.findFirst({ where: { phone, status: { notIn: ["paid", "rejected"] } }, orderBy: { createdAt: "desc" } });
    const lead =
      existing ??
      (await db.lead.create({
        data: { name: contact.name || "Клиент из Telegram", phone, email: contact.email ?? "", source: "telegram" },
      }));
    leadId = lead.id;
    isNew = !existing;
    if (isNew) await logAction({ action: "lead.created", entity: "lead", entityId: lead.id, details: { to: "из бота продаж" } });
  }
  const updated = await db.botContact.update({
    where: { id: contact.id },
    data: { phone, leadId },
    include: { lead: { select: { assigneeId: true } } },
  });
  await botSay(contact.id, chatId, "Спасибо! Телефон записал — эксперт свяжется, если понадобится. А пока спрашивайте, отвечу.", SALES_KEYBOARD);
  await notifyTelegram(
    `${isNew ? "Новая заявка из Telegram" : "Клиент оставил телефон в Telegram"}: ${updated.name || "без имени"}, +${phone}\nОткрыть: ${siteUrl(`/leads/${leadId}`)}`,
    { alsoUserIds: [updated.lead?.assigneeId], buttons: expertButtons(updated.id) },
  );
}

// ─── Ответ ИИ ───────────────────────────────────────────────────────────

async function deliver(contactId: string, chatId: string, reply: SalesReply) {
  let markup: object | undefined;
  if (reply.payment) markup = inline([[{ text: `Оплатить «${reply.payment.title}»`, url: reply.payment.url }]]);
  else if (reply.askPhone) {
    markup = { keyboard: [[{ text: "Отправить телефон", request_contact: true }], ...SALES_KEYBOARD.keyboard], resize_keyboard: true };
  }
  if (reply.text) await botSay(contactId, chatId, reply.text, markup);
  if (reply.handoff) await handOff(contactId, reply.handoff.reason);
}

async function onClientText(contact: NonNullable<Awaited<ReturnType<typeof findContact>>>, chatId: string, text: string) {
  await saveMessage(contact.id, "client", text);

  // Отвечает эксперт — бот молчит и пересылает сообщение команде
  if (contact.mode === "expert") {
    const lead = contact.leadId ? await db.lead.findUnique({ where: { id: contact.leadId }, select: { assigneeId: true } }) : null;
    await notifyTelegram(`Сообщение от клиента (бот продаж): ${contact.name || "без имени"}\n${text.slice(0, 1500)}`, {
      alsoUserIds: [lead?.assigneeId],
      buttons: expertButtons(contact.id),
    });
    return;
  }

  // Защита от расходов: слишком много сообщений за час — зовём эксперта вместо нейросети
  const hourAgo = new Date(Date.now() - 3_600_000);
  const recent = await db.botMessage.count({ where: { contactId: contact.id, role: "client", createdAt: { gte: hourAgo } } });
  if (recent > MAX_CLIENT_MESSAGES_PER_HOUR) {
    await botSay(contact.id, chatId, "Вопросов много — позвал эксперта, он ответит здесь.");
    await handOff(contact.id, "Много сообщений подряд");
    return;
  }

  await telegramApi("sendChatAction", { chat_id: chatId, action: "typing" }, 10_000, salesBotToken());
  const reply = await answerClient(contact, text);
  if (!reply) {
    await botSay(contact.id, chatId, "Сейчас не получается ответить. Позвал эксперта — он напишет здесь.");
    await handOff(contact.id, "ИИ не смог ответить");
    return;
  }
  await deliver(contact.id, chatId, reply);
}

// ─── Входящие ───────────────────────────────────────────────────────────

export async function handleSalesUpdate(update: SalesUpdate): Promise<void> {
  // Человек остановил или снова запустил бота
  if (update.my_chat_member) {
    const status = update.my_chat_member.new_chat_member?.status;
    if (status === "kicked" || status === "member") {
      await db.botContact.updateMany({
        where: { bot: BOT, chatId: String(update.my_chat_member.chat.id) },
        data: { blocked: status === "kicked" },
      });
    }
    return;
  }

  if (update.callback_query) {
    const cq = update.callback_query;
    await telegramApi("answerCallbackQuery", { callback_query_id: cq.id }, 10_000, salesBotToken());
    const chat = cq.message?.chat;
    if (!chat || chat.type !== "private" || !cq.data) return;
    const chatId = String(chat.id);

    if (cq.data === "consent:yes") {
      const name = [cq.from?.first_name, cq.from?.last_name].filter(Boolean).join(" ").slice(0, 100);
      await db.botContact.upsert({
        where: { bot_chatId: { bot: BOT, chatId } },
        create: { bot: BOT, chatId, name, username: cq.from?.username ?? null, consentAt: new Date() },
        update: { consentAt: new Date(), blocked: false },
      });
      await askMailingConsent(chatId);
      return;
    }
    const contact = await findContact(chatId);
    if (!contact?.consentAt) return askConsent(chatId, cq.from?.first_name ?? "");

    if (cq.data === "mailing:yes" || cq.data === "mailing:no") {
      await db.botContact.update({ where: { id: contact.id }, data: { mailingConsentAt: cq.data === "mailing:yes" ? new Date() : null } });
      return welcome(contact.id, chatId);
    }
    if (cq.data === "forget:yes") return forgetContact(chatId);
    if (cq.data === "forget:no") return void (await send(chatId, "Хорошо, ничего не удаляем.", SALES_KEYBOARD));
    return;
  }

  const message = update.message;
  if (!message || message.chat.type !== "private") return;
  const chatId = String(message.chat.id);
  const text = (message.text ?? "").trim();
  const contact = await findContact(chatId);

  // До согласия ничего не сохраняем и не отвечаем по существу
  if (!contact?.consentAt) return askConsent(chatId, message.from?.first_name ?? "");

  if (text === "/start") return welcome(contact.id, chatId);
  if (text === "/stop") {
    await db.botContact.update({ where: { id: contact.id }, data: { mailingConsentAt: null } });
    await send(chatId, "Больше не будем присылать новости. Передумаете — напишите /subscribe.");
    return;
  }
  if (text === "/subscribe") {
    await db.botContact.update({ where: { id: contact.id }, data: { mailingConsentAt: new Date() } });
    await send(chatId, "Подписка на новости включена. Отписаться — /stop.");
    return;
  }

  // Телефон кнопкой — принимаем только свой номер, не пересланный чужой контакт
  if (message.contact) {
    if (message.contact.user_id && message.from && message.contact.user_id !== message.from.id) {
      await send(chatId, "Пожалуйста, отправьте свой номер кнопкой «Оставить телефон».");
      return;
    }
    return saveContactPhone(contact, chatId, message.contact.phone_number);
  }
  if (!text) {
    await send(chatId, "Я понимаю только текст. Напишите вопрос словами.");
    return;
  }

  if (text === SALES_BUTTONS.courses) return showCourses(contact.id, chatId);
  if (text === SALES_BUTTONS.docs) return showDocs(contact.id, chatId);
  if (text === SALES_BUTTONS.expert) {
    await saveMessage(contact.id, "client", text);
    await botSay(contact.id, chatId, "Позвал эксперта — он ответит здесь, в этом чате.");
    await handOff(contact.id, "Нажал «Позвать эксперта»");
    return;
  }
  if (text === SALES_BUTTONS.forget) {
    await send(
      chatId,
      "Удалить переписку, телефон, почту и согласия? Это нельзя отменить.",
      inline([[{ text: "Да, удалить", callback_data: "forget:yes" }], [{ text: "Отмена", callback_data: "forget:no" }]]),
    );
    return;
  }
  if (text.startsWith("/")) return welcome(contact.id, chatId);

  await onClientText(contact, chatId, text.slice(0, MAX_CLIENT_MESSAGE_LENGTH));
}

/** Сообщение подписчику бота продаж — для рассылок. */
export async function sendToSalesContact(chatId: string, text: string): Promise<boolean> {
  return send(chatId, text);
}
