import { expect, test } from "@playwright/test";
import { ADMIN, login, logout } from "./helpers";

// Утренняя сводка (модуль автоматизации, урок 6)

test("эксперт меняет время сводки и видит, как она выглядит", async ({ page }) => {
  await login(page, ADMIN.email, ADMIN.password);
  await page.getByRole("link", { name: "Сводки" }).click();
  await expect(page.getByTestId("report-preview")).toContainText("Сводка за");
  await expect(page.getByTestId("report-preview")).toContainText("Новые заявки");

  await page.getByLabel("Во сколько (по времени школы)").fill("08:30");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("Сводка будет приходить в 08:30")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Во сколько (по времени школы)")).toHaveValue("08:30");

  await page.getByLabel("Во сколько (по времени школы)").fill("09:00");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("Сводка будет приходить в 09:00")).toBeVisible();
});

test("куратор не открывает настройки сводки", async ({ page }) => {
  await login(page, "maria@example.com", "test12345");
  await expect(page.getByRole("link", { name: "Сводки" })).toHaveCount(0);
  await page.goto("/reports");
  await expect(page.getByText("Страница не найдена")).toBeVisible();
  await logout(page);
});
