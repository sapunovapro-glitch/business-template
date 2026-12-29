import { missingOperatorFields, type Operator } from "@/lib/legal";

// Проверка перед запуском (урок 10): что ещё не готово к работе с настоящими клиентами.
// Только вычисления — данные передаются снаружи, поэтому функцию легко проверить тестами.

export type LaunchStatus = "ok" | "warn" | "bad";
export type LaunchCheck = { id: string; title: string; status: LaunchStatus; hint: string };

type Input = {
  env: Record<string, string | undefined>;
  operator: Operator;
  demoUsers: number;
  demoCourses: number;
  publishedCourses: number;
};

export function launchChecks({ env, operator, demoUsers, demoCourses, publishedCourses }: Input): LaunchCheck[] {
  const url = env.BETTER_AUTH_URL ?? "";
  const secret = env.BETTER_AUTH_SECRET ?? "";
  const provider = env.PAYMENT_PROVIDER || "demo";
  const missing = missingOperatorFields(operator);
  const checks: LaunchCheck[] = [
    {
      id: "https",
      title: "Сайт открывается по защищённому адресу https://",
      status: url.startsWith("https://") && !url.includes("localhost") ? "ok" : "bad",
      hint: "В .env на сервере: BETTER_AUTH_URL=\"https://ваш-домен\" и DOMAIN=\"ваш-домен\".",
    },
    {
      id: "secret",
      title: "Секретный ключ входа заменён на свой",
      status: secret.length >= 32 && !secret.includes("замените") ? "ok" : "bad",
      hint: "На сервере выполните openssl rand -base64 32 и вставьте результат в BETTER_AUTH_SECRET.",
    },
    {
      id: "demo",
      title: "Тестовые пользователи и курсы убраны",
      status: env.DEMO_DATA === "true" ? "bad" : demoUsers + demoCourses > 0 ? "warn" : "ok",
      hint: "DEMO_DATA=\"false\" в .env. Тестовые записи (Анна, Олег, Мария, демо-курсы) удалите или скройте в разделах.",
    },
    {
      id: "payments",
      title: "Подключена настоящая оплата",
      status:
        provider === "demo"
          ? "bad"
          : provider === "tbank" && !(env.TBANK_TERMINAL_KEY && env.TBANK_PASSWORD)
            ? "bad"
            : provider === "tbank" && /demo/i.test(env.TBANK_TERMINAL_KEY ?? "")
              ? "warn"
              : "ok",
      hint:
        provider === "demo"
          ? "Сейчас включена учебная касса — настоящие деньги не придут. Подключите банк по DEPLOY.md («Оплата на рабочем сервере») или ссылку на оплату."
          : "Ключи боевого (не тестового) терминала — в .env на сервере. Проверьте оплату на небольшую сумму и возврат.",
    },
    {
      id: "operator",
      title: "Реквизиты и контакты на сайте",
      status: missing.length === 0 ? "ok" : "bad",
      hint: missing.length ? `Не заполнено: ${missing.join(", ")}. Это переменные OPERATOR_… и CONTACT_… в .env.` : "Видны в подвале каталога, в оферте и политике.",
    },
    {
      id: "courses",
      title: "В каталоге есть опубликованные курсы",
      status: publishedCourses > 0 ? "ok" : "bad",
      hint: "Добавьте курсы в разделе «Курсы» и отметьте «Опубликован».",
    },
    {
      id: "telegram",
      title: "Уведомления о заявках, записях и оплатах приходят в Telegram",
      status: env.TELEGRAM_BOT_TOKEN ? "ok" : "warn",
      hint: "Необязательно, но удобно: TELEGRAM_BOT_TOKEN в .env, затем каждый сотрудник нажимает «Подключить Telegram» в профиле.",
    },
    {
      id: "sales_bot",
      title: "Бот продаж отвечает клиентам в Telegram",
      status: env.TG_SALES_BOT_TOKEN ? "ok" : "warn",
      hint: "Необязательно: TG_SALES_BOT_TOKEN в .env — отдельный бот от @BotFather (модуль автоматизации, урок 4).",
    },
    {
      id: "support_bot",
      title: "Бот поддержки отвечает ученикам в Telegram",
      status: env.TG_SUPPORT_BOT_TOKEN ? "ok" : "warn",
      hint: "Необязательно: TG_SUPPORT_BOT_TOKEN в .env — третий бот от @BotFather (модуль автоматизации, урок 5).",
    },
    {
      id: "ai",
      title: "Подключена нейросеть для помощника в боте",
      status: env.ANTHROPIC_API_KEY ? "ok" : "warn",
      hint: "Необязательно: ANTHROPIC_API_KEY в .env (модуль автоматизации, урок 3). Без ключа на сервере ИИ выключен.",
    },
    {
      id: "mail",
      title: "Подключена почта для рассылок",
      status: env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASSWORD ? "ok" : "warn",
      hint: "Необязательно, если рассылки не нужны: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD и MAIL_FROM в .env (модуль автоматизации, урок 2).",
    },
  ];
  return checks;
}

export function launchSummary(checks: LaunchCheck[]): LaunchStatus {
  if (checks.some((c) => c.status === "bad")) return "bad";
  if (checks.some((c) => c.status === "warn")) return "warn";
  return "ok";
}
