import { expect, test, type Page } from "@playwright/test";
import { ADMIN, login, logout, register, uniqueEmail } from "./helpers";

// Дашборд (урок 8): цифры сходятся с ручным подсчётом, куратор не видит выручку.

async function revenue(page: Page): Promise<number> {
  await page.goto("/dashboard?period=week");
  const text = await page.getByTestId("stat").filter({ hasText: "Выручка" }).locator("p").first().textContent();
  return Number((text ?? "").replace(/[^\d,]/g, "").replace(",", "."));
}

test("выручка за неделю растёт ровно на сумму новой оплаты", async ({ page }) => {
  const title = `Курс для дашборда ${Date.now()}`;
  await login(page, ADMIN.email, ADMIN.password);
  const before = await revenue(page);
  await page.goto("/courses");
  await page.getByRole("button", { name: "Добавить курс" }).click();
  await page.getByLabel("Название").fill(title);
  await page.getByLabel("Цена, ₽").fill("1234");
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(page.getByRole("row", { name: new RegExp(title) })).toBeVisible();
  await logout(page);

  await register(page, "Покупатель Для Дашборда", uniqueEmail("dash"), "password123");
  await page.goto("/purchases");
  await page.getByTestId("course-card").filter({ hasText: title }).getByRole("button", { name: "Оплатить" }).click();
  await page.getByRole("button", { name: "Оплатить успешно" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Оплата прошла" })).toBeVisible();
  await logout(page);

  await login(page, ADMIN.email, ADMIN.password);
  expect(await revenue(page)).toBe(before + 1234);
  // Смена периода меняет цифры и график, страница не падает
  await page.getByRole("link", { name: "Год" }).click();
  await expect(page).toHaveURL(/period=year/);
  await expect(page.getByText("По месяцам за год")).toBeVisible();
});

test("куратор видит свои заявки, но не выручку школы", async ({ page }) => {
  const email = uniqueEmail("curator-dash");
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/users");
  await page.getByRole("button", { name: "Добавить пользователя" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Имя").fill("Куратор Дашборд");
  await dialog.getByLabel("Почта").fill(email);
  await dialog.getByLabel("Пароль").fill("curator123");
  await dialog.getByLabel("Роль", { exact: true }).selectOption({ label: "Куратор" });
  await dialog.getByRole("button", { name: "Добавить" }).click();
  await expect(page.getByText("Пользователь добавлен")).toBeVisible();
  await logout(page);

  await login(page, email, "curator123");
  await page.goto("/dashboard");
  await expect(page.getByText("Мои заявки по статусам")).toBeVisible();
  await expect(page.getByText("Выручка")).toHaveCount(0);
  await expect(page.getByText("Средний чек")).toHaveCount(0);
});
