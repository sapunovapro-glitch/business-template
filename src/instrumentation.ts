// Выполняется один раз при запуске сервиса.
// Модуль автоматизации: запускаем ботов, у которых в .env есть токен
// (урок 2 — бот школы TELEGRAM_BOT_TOKEN, урок 4 — бот продаж TG_SALES_BOT_TOKEN,
// урок 5 — бот поддержки TG_SUPPORT_BOT_TOKEN).

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startBots } = await import("@/lib/bots");
  startBots();
}
