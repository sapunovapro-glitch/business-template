import { expect, test } from "@playwright/test";
import { ADMIN, login, register, uniqueEmail } from "./helpers";

// Раздел «Курсы» (урок 2): владелец добавляет курс, ученик раздел не открывает.

test("владелец добавляет, меняет и удаляет курс", async ({ page }) => {
  const title = `Тестовый курс ${Date.now()}`;
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/courses");
  await page.getByRole("button", { name: "Добавить курс" }).click();
  await page.getByLabel("Название").fill(title);
  await page.getByLabel("Цена, ₽").fill("15000");
  await page.getByLabel("Длительность, недель").fill("6");
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  const row = page.getByRole("row", { name: new RegExp(title) });
  await expect(row).toBeVisible();
  await expect(row).toContainText("15 000");

  await row.getByRole("button", { name: "Изменить курс" }).click();
  await page.getByLabel("Цена, ₽").fill("17500");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(row).toContainText("17 500");

  await row.getByRole("button", { name: "Удалить курс" }).click();
  await page.getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(row).toHaveCount(0);
});

test("отрицательную цену сервис не принимает", async ({ page }) => {
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/courses");
  await page.getByRole("button", { name: "Добавить курс" }).click();
  await page.getByLabel("Название").fill("Курс с ошибкой");
  const price = page.getByLabel("Цена, ₽");
  // Убираем проверку браузера, чтобы убедиться, что проверяет сервер
  await price.evaluate((el) => el.removeAttribute("min"));
  await price.fill("-500");
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(page.getByText("Цена не может быть отрицательной")).toBeVisible();
});

test("ученик не может открыть раздел курсов даже по прямой ссылке", async ({ page }) => {
  await register(page, "Ученик Тестовый", uniqueEmail("student"), "password123");
  await expect(page.getByRole("link", { name: "Курсы" })).toHaveCount(0);
  await page.goto("/courses");
  await expect(page.getByText("Страница не найдена")).toBeVisible();
});
