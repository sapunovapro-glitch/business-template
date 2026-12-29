import "server-only";
import { db } from "@/lib/db";

// Бот школы в Telegram.
// Урок 5 (сервисы): уведомления в один чат из TELEGRAM_CHAT_ID.
// Модуль автоматизации, урок 2: каждый сотрудник подключает свой Telegram в профиле,
// и бот сам решает, кому что прислать: эксперту — всё, куратору — только его заявки.
// Настройки в .env: TELEGRAM_BOT_TOKEN — токен бота от @BotFather.
// Если токен не задан — уведомления просто не отправляются, сервис работает как обычно.

export function botToken(): string | null {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() || null;
}

/** Токен бота продаж (модуль автоматизации, урок 4) — отдельный бот для клиентов. */
export function salesBotToken(): string | null {
  return process.env.TG_SALES_BOT_TOKEN?.trim() || null;
}

/** Токен бота поддержки (модуль автоматизации, урок 5) — для учеников. */
export function supportBotToken(): string | null {
  return process.env.TG_SUPPORT_BOT_TOKEN?.trim() || null;
}

/**
 * Вызов метода Telegram. Ошибка Telegram никогда не ломает работу сервиса — только пишется в журнал сервера.
 * token — какой бот отвечает; по умолчанию бот школы.
 */
export async function telegramApi<T = unknown>(
  method: string,
  params: Record<string, unknown> = {},
  timeoutMs = 10_000,
  token: string | null = botToken(),
): Promise<T | null> {
  if (!token) return null;
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await response.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
    if (!response.ok || !data?.ok) {
      // Токен в журнал не пишем
      console.error(`[telegram] ${method}: ${response.status} ${data?.description ?? ""}`);
      return null;
    }
    return data.result ?? null;
  } catch (error) {
    console.error(`[telegram] ${method}:`, error instanceof Error ? error.message : error);
    return null;
  }
}

export type InlineButton = { text: string; callback_data?: string; url?: string };

export async function sendTelegramMessage(
  chatId: string,
  text: string,
  buttons?: InlineButton[][],
  token: string | null = botToken(),
): Promise<boolean> {
  const result = await telegramApi(
    "sendMessage",
    {
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
      ...(buttons && { reply_markup: { inline_keyboard: buttons } }),
    },
    10_000,
    token,
  );
  return result !== null;
}

let cachedUsername: string | null = null;

/** Имя бота (@school_bot) — нужно для ссылки «Подключить Telegram». */
export async function botUsername(): Promise<string | null> {
  if (cachedUsername) return cachedUsername;
  const me = await telegramApi<{ username?: string }>("getMe");
  cachedUsername = me?.username ?? null;
  return cachedUsername;
}

type NotifyOptions = {
  // Кроме эксперта, прислать ещё этим сотрудникам (например, куратору его заявку)
  alsoUserIds?: (string | null | undefined)[];
  // Прислать только этим сотрудникам, без эксперта
  onlyUserIds?: string[];
  // Кнопки под сообщением (модуль автоматизации, урок 3: «Подготовить ответ»)
  buttons?: InlineButton[][];
};

/**
 * Уведомление команде: всем экспертам с подключённым Telegram и тем, кого передали в alsoUserIds.
 * Старый способ из урока 5 (TELEGRAM_CHAT_ID) тоже работает.
 */
export async function notifyTelegram(text: string, options: NotifyOptions = {}): Promise<void> {
  if (!botToken()) return;
  try {
    const only = options.onlyUserIds;
    const extraIds = (options.alsoUserIds ?? []).filter((id): id is string => Boolean(id));
    const team = await db.user.findMany({
      where: {
        telegramChatId: { not: null },
        banned: false,
        role: { in: ["admin", "manager"] },
        ...(only
          ? { id: { in: only } }
          : { OR: [{ role: "admin" }, ...(extraIds.length ? [{ id: { in: extraIds } }] : [])] }),
      },
      select: { telegramChatId: true },
    });
    const chats = new Set(team.map((u) => u.telegramChatId as string));
    const legacyChat = process.env.TELEGRAM_CHAT_ID?.trim();
    if (legacyChat && !only) chats.add(legacyChat);
    for (const chatId of chats) {
      await sendTelegramMessage(chatId, text, chatId === legacyChat ? undefined : options.buttons);
    }
  } catch (error) {
    // Ошибка уведомления не должна мешать заявке, записи или оплате
    console.error("[telegram] уведомление не отправлено", error instanceof Error ? error.message : error);
  }
}
