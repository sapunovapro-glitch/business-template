import { expect, test } from "@playwright/test";
import { ADMIN, login, register, uniqueEmail } from "./helpers";

// Запуск (урок 10): документы открыты всем, проверка «Перед запуском» — только эксперту.

test("оферта и политика открываются без входа и есть в подвале каталога", async ({ page }) => {
  await page.goto("/catalog");
  await page.getByRole("link", { name: "Договор-оферта" }).click();
  await expect(page.getByRole("heading", { name: /Договор-оферта/ })).toBeVisible();
  await page.getByRole("link", { name: "Политика обработки персональных данных" }).click();
  await expect(page.getByRole("heading", { name: "Политика обработки персональных данных" })).toBeVisible();
});

test("без галочки согласия регистрация не проходит", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Имя").fill("Без согласия");
  await page.getByLabel("Почта").fill(uniqueEmail("noconsent"));
  await page.getByLabel("Пароль", { exact: true }).fill("password123");
  await page.getByLabel("Пароль ещё раз").fill("password123");
  await page.getByRole("button", { name: "Зарегистрироваться" }).click();
  await expect(page).toHaveURL(/\/register/);
});

test("эксперт видит проверку перед запуском: учебная касса — красным", async ({ page }) => {
  await login(page, ADMIN.email, ADMIN.password);
  await page.getByRole("link", { name: "Перед запуском" }).click();
  await expect(page.getByTestId("launch-summary")).toContainText("Пока рано запускать");
  await expect(page.getByTestId("launch-payments")).toHaveAttribute("data-status", "bad");
  // Значения ключей на странице не показываются
  await expect(page.locator("body")).not.toContainText(process.env.BETTER_AUTH_SECRET ?? "never-shown-secret");
});

test("ученик не открывает «Перед запуском»", async ({ page }) => {
  await register(page, "Ученик", uniqueEmail("launch"), "password123");
  await expect(page.getByRole("link", { name: "Перед запуском" })).toHaveCount(0);
  await page.goto("/launch");
  await expect(page.getByText("Страница не найдена")).toBeVisible();
});
