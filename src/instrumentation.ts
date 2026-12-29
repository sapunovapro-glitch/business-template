// Выполняется один раз при запуске сервиса.
// Модуль автоматизации, урок 2: запускаем бота школы, если в .env есть TELEGRAM_BOT_TOKEN.

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startTeamBot } = await import("@/lib/team-bot-poller");
  startTeamBot();
}
