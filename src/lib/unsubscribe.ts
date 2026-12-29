import { createHmac, timingSafeEqual } from "node:crypto";

// Ссылка «Отписаться» в каждом письме рассылки (модуль автоматизации, урок 2).
// В ссылке — адрес и подпись. Подпись делается секретом сервиса, поэтому чужой адрес
// по ссылке не отпишешь: подделать подпись без секрета нельзя.

function secret(): string {
  return process.env.BETTER_AUTH_SECRET || "dev-secret";
}

function sign(email: string): string {
  return createHmac("sha256", secret()).update(`unsubscribe:${email}`).digest("base64url").slice(0, 32);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function unsubscribeToken(email: string): string {
  const normalized = normalizeEmail(email);
  return `${Buffer.from(normalized).toString("base64url")}.${sign(normalized)}`;
}

/** Возвращает адрес, если подпись верная, иначе null. */
export function readUnsubscribeToken(token: string): string | null {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  let email: string;
  try {
    email = Buffer.from(encoded, "base64url").toString("utf8");
  } catch {
    return null;
  }
  if (!email.includes("@") || email.length > 320) return null;
  const expected = Buffer.from(sign(email));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return email;
}
