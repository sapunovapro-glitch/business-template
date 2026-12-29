import "server-only";
import { botToken, telegramApi } from "@/lib/telegram";
import { handleTeamUpdate, type TgUpdate } from "@/lib/team-bot";

// Как бот получает сообщения (модуль автоматизации, урок 2).
// Сервис сам раз за разом спрашивает у Telegram: «есть новые сообщения?» (это называется long polling).
// Так боту не нужен свой адрес в интернете и домен: он работает и в облаке GitHub, и на сервере.
// Запускается один раз при старте сервиса — из src/instrumentation.ts.
// Выключить: TELEGRAM_POLLING="false" в .env (например, если тот же бот уже работает на сервере).

const globalForBot = globalThis as unknown as { teamBotStarted?: boolean };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function startTeamBot(): void {
  if (globalForBot.teamBotStarted) return;
  if (process.env.TELEGRAM_POLLING === "false") return;
  globalForBot.teamBotStarted = true;
  void loop();
}

async function loop() {
  // Ждём токен: в облаке GitHub его вставляют в .env, когда сервис уже работает,
  // и сервис подхватывает его сам — перезапускать ничего не нужно
  while (!botToken()) await sleep(15_000);
  // Проверяем токен. Неверный — пишем об этом один раз и пробуем снова (вдруг его уже исправили)
  let warned = false;
  while (!(await telegramApi<{ username?: string }>("getMe"))) {
    if (!warned) console.error("[бот школы] Telegram не принял токен — проверьте TELEGRAM_BOT_TOKEN в .env");
    warned = true;
    await sleep(30_000);
  }
  // Если раньше боту был задан адрес (webhook), Telegram не отдаст сообщения по запросу — снимаем его
  await telegramApi("deleteWebhook", { drop_pending_updates: false });
  console.log("[бот школы] запущен, ждёт сообщения");
  let offset = 0;
  for (;;) {
    const updates = await telegramApi<TgUpdate[]>(
      "getUpdates",
      { offset, timeout: 25, allowed_updates: ["message", "callback_query"] },
      35_000,
    );
    if (!updates) {
      // Нет связи или этот же бот запущен где-то ещё — подождём и попробуем снова
      await sleep(5_000);
      continue;
    }
    for (const update of updates) {
      offset = update.update_id + 1;
      try {
        await handleTeamUpdate(update);
      } catch (error) {
        console.error("[бот школы] ошибка при обработке сообщения:", error instanceof Error ? error.message : error);
      }
    }
  }
}
