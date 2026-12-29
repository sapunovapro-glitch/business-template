import { expect, test } from "@playwright/test";
import { ADMIN, login } from "./helpers";

// Конкуренты (модуль автоматизации, урок 7). Сам сбор страниц проверяется без интернета — отдельно.

test("эксперт добавляет и удаляет конкурента, внутренние адреса не принимаются", async ({ page }) => {
  await login(page, ADMIN.email, ADMIN.password);
  await expect(page.getByRole("link", { name: "Конкуренты" })).toBeVisible();
  await page.goto("/competitors");
  await expect(page.getByRole("heading", { name: "Конкуренты", exact: true })).toBeVisible();

  await page.getByLabel("Школа").fill("Сервер изнутри");
  await page.getByLabel("Страница с курсами и ценами").fill("http://127.0.0.1/admin");
  await page.getByRole("button", { name: "Добавить" }).click();
  await expect(page.getByText("Нужна ссылка на открытую страницу")).toBeVisible();

  const name = `Школа ${Date.now()}`;
  await page.getByLabel("Школа").fill(name);
  await page.getByLabel("Страница с курсами и ценами").fill(`https://example.com/courses-${Date.now()}`);
  await page.getByRole("button", { name: "Добавить" }).click();
  await expect(page.getByTestId("competitor").filter({ hasText: name })).toContainText("ещё не собирали");

  await page.getByRole("button", { name: `Удалить ${name}` }).click();
  await page.getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(page.getByTestId("competitor").filter({ hasText: name })).toHaveCount(0);
});

test("куратор не открывает раздел «Конкуренты»", async ({ page }) => {
  await login(page, "maria@example.com", "test12345");
  await expect(page.getByRole("link", { name: "Конкуренты" })).toHaveCount(0);
  await page.goto("/competitors");
  await expect(page.getByText("Страница не найдена")).toBeVisible();
});
