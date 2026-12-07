import "server-only";

// Уведомления эксперту в Telegram (урок 5).
// Настройки в .env: TELEGRAM_BOT_TOKEN — токен бота от @BotFather, TELEGRAM_CHAT_ID — куда писать.
// Если настройки не заданы — уведомления просто не отправляются, сервис работает как обычно.

export async function notifyTelegram(text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) console.error(`[telegram] не отправлено: ${response.status}`);
  } catch (error) {
    // Ошибка Telegram не должна мешать записи
    console.error("[telegram] не отправлено", error instanceof Error ? error.message : error);
  }
}
