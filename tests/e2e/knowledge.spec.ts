import { expect, test } from "@playwright/test";
import { ADMIN, login, logout, register, uniqueEmail } from "./helpers";

// База знаний для ИИ (модуль автоматизации, урок 3)

const CURATOR = { email: "maria@example.com", password: "test12345" };

test("эксперт добавляет и удаляет запись в базе знаний", async ({ page }) => {
  await login(page, ADMIN.email, ADMIN.password);
  await page.getByRole("link", { name: "База знаний" }).click();
  await expect(page.getByRole("heading", { name: "База знаний" })).toBeVisible();
  await expect(page.getByText("Возврат денег")).toBeVisible();

  const title = `Есть ли рассрочка ${Date.now()}`;
  await page.getByLabel("О чём").fill(title);
  await page.getByLabel("Текст").fill("Да, на 3 месяца без переплаты.");
  await page.getByRole("button", { name: "Добавить" }).click();
  await expect(page.getByText(title)).toBeVisible();

  const item = page.locator("div.flex.items-start", { hasText: title });
  await item.getByRole("button", { name: "Удалить запись" }).click();
  await page.getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(page.getByText(title)).toHaveCount(0);
});

test("куратор и ученик не открывают базу знаний", async ({ page }) => {
  await login(page, CURATOR.email, CURATOR.password);
  await expect(page.getByRole("link", { name: "База знаний" })).toHaveCount(0);
  await page.goto("/knowledge");
  await expect(page.getByText("Страница не найдена")).toBeVisible();

  await logout(page);
  await register(page, "Ученик Знаний", uniqueEmail("kb-student"), "password123");
  await page.goto("/knowledge");
  await expect(page.getByText("Страница не найдена")).toBeVisible();
});
