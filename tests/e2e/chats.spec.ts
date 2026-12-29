import { expect, test } from "@playwright/test";
import { ADMIN, login, logout, register, uniqueEmail } from "./helpers";

// Диалоги бота продаж (модуль автоматизации, урок 4)

const CURATOR = { email: "maria@example.com", password: "test12345" };

test("эксперт видит переписку бота продаж и переключает, кто отвечает", async ({ page }) => {
  await login(page, ADMIN.email, ADMIN.password);
  await page.getByRole("link", { name: "Диалоги" }).click();
  await expect(page.getByRole("heading", { name: "Диалоги" })).toBeVisible();
  await page.getByRole("link", { name: /Ольга/ }).first().click();
  await expect(page.getByText("Сколько стоит курс по SMM?")).toBeVisible();

  const toExpert = page.getByRole("button", { name: "Отвечу сам" });
  if (await toExpert.isVisible()) await toExpert.click();
  await expect(page.getByRole("button", { name: "Вернуть ИИ" })).toBeVisible();
  await page.getByRole("button", { name: "Вернуть ИИ" }).click();
  await expect(page.getByRole("button", { name: "Отвечу сам" })).toBeVisible();

  // Напоминание вручную: каждому только один раз
  await page.getByRole("button", { name: "Напомнить об оплате сейчас" }).click();
  await expect(page.getByText(/Напоминаний отправлено|Напоминать некому/)).toBeVisible();
});

test("куратор не видит чужие переписки, ученик не открывает раздел", async ({ page }) => {
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/chats");
  await page.getByRole("link", { name: /Ольга/ }).first().click();
  await page.waitForURL(/id=/);
  const url = page.url();
  await logout(page);

  // Заявка этого клиента куратору не назначена — переписка для него «не найдена»
  await login(page, CURATOR.email, CURATOR.password);
  await page.goto("/chats");
  await expect(page.getByRole("link", { name: /Ольга/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Напомнить об оплате сейчас" })).toHaveCount(0);
  await page.goto(url);
  await expect(page.getByText("Страница не найдена")).toBeVisible();
  await logout(page);

  await register(page, "Ученик Диалогов", uniqueEmail("chat-student"), "password123");
  await page.goto("/chats");
  await expect(page.getByText("Страница не найдена")).toBeVisible();
});
