import { expect, type Page } from "@playwright/test";

export const ADMIN = {
  email: process.env.ADMIN_EMAIL || "admin@example.com",
  password: process.env.ADMIN_PASSWORD || "admin12345",
};

export function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.local`;
}

// Защита от подбора пароля считает попытки входа по адресу компьютера.
// Чтобы тесты, которые много раз входят подряд, не упирались в этот лимит,
// каждый вход в тестах идёт как будто с нового адреса.
// На рабочем сервере это не работает: Caddy подставляет настоящий адрес посетителя.
async function withFreshIp(page: Page) {
  const part = () => Math.floor(Math.random() * 250) + 1;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${part()}.${part()}.${part()}` });
}

export async function login(page: Page, email: string, password: string) {
  await withFreshIp(page);
  await page.goto("/login");
  await page.getByLabel("Почта").fill(email);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export async function register(page: Page, name: string, email: string, password: string) {
  await withFreshIp(page);
  await page.goto("/register");
  await page.getByLabel("Имя").fill(name);
  await page.getByLabel("Почта").fill(email);
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByLabel("Пароль ещё раз").fill(password);
  await page.getByLabel(/Согласен на обработку/).check();
  await page.getByRole("button", { name: "Зарегистрироваться" }).click();
  // После регистрации ученик попадает в свой кабинет (до урока 6 — в профиль)
  await expect(page).toHaveURL(/\/(learn|profile)/);
}

export async function logout(page: Page) {
  await page.context().clearCookies();
}
