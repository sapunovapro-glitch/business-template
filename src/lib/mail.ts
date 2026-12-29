import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

// Отправка писем (модуль автоматизации, урок 2).
// Настройки почты в .env: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, MAIL_FROM.
// Для Яндекс Почты: smtp.yandex.ru, порт 465, логин — адрес ящика, пароль — «пароль приложения»
// (создаётся в настройках Яндекс ID, обычный пароль от почты не подойдёт).
//
// Пока почта не подключена, работает «учебная почта»: письма никуда не уходят,
// а только отмечаются в журнале сервера (в терминале, где запущен сервис). Так можно пройти урок без почтового ящика.
// На рабочем сервере (NODE_ENV=production) учебной почты нет — без настроек письма не отправляются.

export type MailMode = "smtp" | "demo" | "off";

export function mailMode(): MailMode {
  if (process.env.SMTP_HOST?.trim()) return "smtp";
  return process.env.NODE_ENV === "production" ? "off" : "demo";
}

let transporter: Transporter | null = null;
let transporterKey = "";

function getTransporter(): Transporter {
  // Если настройки почты поменяли, создаём подключение заново
  const key = [process.env.SMTP_HOST, process.env.SMTP_PORT, process.env.SMTP_USER, process.env.SMTP_PASSWORD].join("|");
  if (!transporter || key !== transporterKey) {
    transporterKey = key;
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    });
  }
  return transporter;
}

export type Mail = { to: string; subject: string; text: string };

export async function sendMail(mail: Mail): Promise<boolean> {
  const mode = mailMode();
  if (mode === "off") return false;
  if (mode === "demo") {
    // Адрес не печатаем целиком — это персональные данные
    const masked = mail.to.replace(/^(.).*(@.*)$/, "$1***$2");
    console.log(`[учебная почта] письмо для ${masked}: «${mail.subject}»`);
    return true;
  }
  try {
    await getTransporter().sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
    });
    return true;
  } catch (error) {
    console.error("[почта] письмо не отправлено:", error instanceof Error ? error.message : error);
    return false;
  }
}
