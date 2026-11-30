import { expect, test } from "@playwright/test";
import { ADMIN, login } from "./helpers";

// На телефоне меню прячется и открывается кнопкой
test("на телефоне меню открывается кнопкой", async ({ page }) => {
  await login(page, ADMIN.email, ADMIN.password);
  await page.getByRole("button", { name: "Свернуть меню" }).click();
  await page.getByRole("link", { name: "Пользователи" }).click();
  await expect(page.getByRole("heading", { name: "Пользователи" })).toBeVisible();
});
