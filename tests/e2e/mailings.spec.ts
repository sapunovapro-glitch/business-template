import { expect, test } from "@playwright/test";
import { ADMIN, login, logout, register, uniqueEmail } from "./helpers";

// Бот школы и рассылки (модуль автоматизации, урок 2)

const CURATOR = { email: "maria@example.com", password: "test12345" };

test("эксперт видит раздел «Рассылки» и подключение Telegram в профиле", async ({ page }) => {
  await login(page, ADMIN.email, ADMIN.password);
  await page.getByRole("link", { name: "Рассылки" }).click();
  await expect(page.getByRole("heading", { name: "Рассылки" })).toBeVisible();
  await expect(page.getByText(/Почта (ещё )?(не )?подключена/)).toBeVisible();

  await page.goto("/profile");
  await expect(page.getByText("Telegram", { exact: true })).toBeVisible();
});

test("куратор не открывает рассылки, но может подключить Telegram", async ({ page }) => {
  await login(page, CURATOR.email, CURATOR.password);
  await expect(page.getByRole("link", { name: "Рассылки" })).toHaveCount(0);
  await page.goto("/mailings");
  await expect(page.getByText("Страница не найдена")).toBeVisible();
  await page.goto("/profile");
  await expect(page.getByText("Telegram", { exact: true })).toBeVisible();
});

test("ученик не видит ни рассылок, ни подключения бота школы", async ({ page }) => {
  await register(page, "Ученик Рассылок", uniqueEmail("mail-student"), "password123");
  await page.goto("/mailings");
  await expect(page.getByText("Страница не найдена")).toBeVisible();
  await page.goto("/profile");
  await expect(page.getByText("Telegram", { exact: true })).toHaveCount(0);
});

test("страница отписки открывается без входа и не принимает поддельную ссылку", async ({ page }) => {
  await logout(page);
  await page.goto("/unsubscribe?t=fake.token");
  await expect(page.getByText("Отписка от рассылки", { exact: true })).toBeVisible();
  await expect(page.getByText("Ссылка повреждена")).toBeVisible();
  await expect(page.getByRole("button", { name: "Отписаться" })).toHaveCount(0);
});
