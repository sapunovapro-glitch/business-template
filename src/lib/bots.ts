import "server-only";
import { botToken, salesBotToken, supportBotToken, telegramApi } from "@/lib/telegram";
import { handleTeamUpdate, type TgUpdate } from "@/lib/team-bot";
import { handleSalesUpdate } from "@/lib/sales-bot";
import { handleSupportUpdate } from "@/lib/support-bot";
import { startSalesReminders } from "@/lib/sales-reminders";
import { startReportScheduler } from "@/lib/reports";

// Как боты получают сообщения (модуль автоматизации: урок 2 — бот школы, 4 — продаж, 5 — поддержки).
// Сервис сам раз за разом спрашивает у Telegram: «есть новые сообщения?» (это называется long polling).
// Так боту не нужен свой адрес в интернете и домен: он работает и в облаке GitHub, и на сервере.
// Каждый бот — со своим токеном и своим обработчиком. Запускаются один раз при старте сервиса —
// из src/instrumentation.ts.
// Выключить всех: TELEGRAM_POLLING="false" в .env (например, если те же боты уже работают на сервере).

type BotDefinition = {
  name: string;
  tokenEnv: string;
  token: () => string | null;
  handle: (update: TgUpdate) => Promise<void>;
};

const BOTS: BotDefinition[] = [
  { name: "бот школы", tokenEnv: "TELEGRAM_BOT_TOKEN", token: botToken, handle: handleTeamUpdate },
  { name: "бот продаж", tokenEnv: "TG_SALES_BOT_TOKEN", token: salesBotToken, handle: handleSalesUpdate },
  { name: "бот поддержки", tokenEnv: "TG_SUPPORT_BOT_TOKEN", token: supportBotToken, handle: handleSupportUpdate },
];

const globalForBots = globalThis as unknown as { botsStarted?: boolean };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function startBots(): void {
  if (globalForBots.botsStarted) return;
  if (process.env.TELEGRAM_POLLING === "false") return;
  globalForBots.botsStarted = true;
  for (const bot of BOTS) void loop(bot);
  startSalesReminders();
  // Урок 6: утренняя сводка по расписанию — там же, где боты, чтобы её не слали две копии сервиса
  startReportScheduler();
}

async function loop(bot: BotDefinition) {
  // Ждём токен: в облаке GitHub его вставляют в .env, когда сервис уже работает,
  // и сервис подхватывает его сам — перезапускать ничего не нужно
  while (!bot.token()) await sleep(15_000);
  // Проверяем токен. Неверный — пишем об этом один раз и пробуем снова (вдруг его уже исправили)
  let warned = false;
  while (!(await telegramApi<{ username?: string }>("getMe", {}, 10_000, bot.token()))) {
    if (!warned) console.error(`[${bot.name}] Telegram не принял токен — проверьте ${bot.tokenEnv} в .env`);
    warned = true;
    await sleep(30_000);
  }
  // Если раньше боту был задан адрес (webhook), Telegram не отдаст сообщения по запросу — снимаем его
  await telegramApi("deleteWebhook", { drop_pending_updates: false }, 10_000, bot.token());
  console.log(`[${bot.name}] запущен, ждёт сообщения`);
  let offset = 0;
  for (;;) {
    const updates = await telegramApi<TgUpdate[]>(
      "getUpdates",
      { offset, timeout: 25, allowed_updates: ["message", "callback_query", "my_chat_member"] },
      35_000,
      bot.token(),
    );
    if (!updates) {
      // Нет связи, токен убрали или этот же бот запущен где-то ещё — подождём и попробуем снова
      await sleep(5_000);
      continue;
    }
    for (const update of updates) {
      offset = update.update_id + 1;
      try {
        await bot.handle(update);
      } catch (error) {
        console.error(`[${bot.name}] ошибка при обработке сообщения:`, error instanceof Error ? error.message : error);
      }
    }
  }
}
