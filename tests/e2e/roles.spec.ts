import { expect, test, type Page } from "@playwright/test";
import { ADMIN, login, logout, register, uniqueEmail } from "./helpers";

// Роли онлайн-школы (урок 3): эксперт, куратор, ученик.

async function createCurator(page: Page, email: string, password: string) {
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/users");
  await page.getByRole("button", { name: "Добавить пользователя" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Имя").fill("Куратор Тестовый");
  await dialog.getByLabel("Почта").fill(email);
  await dialog.getByLabel("Пароль").fill(password);
  await dialog.getByLabel("Роль", { exact: true }).selectOption({ label: "Куратор" });
  await dialog.getByRole("button", { name: "Добавить" }).click();
  await expect(page.getByText("Пользователь добавлен")).toBeVisible();
  await logout(page);
}

test("новый ученик сам регистрируется и видит, что он ученик", async ({ page }) => {
  await register(page, "Ученик Новый", uniqueEmail("student"), "password123");
  await expect(page.getByText("Ученик", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Ученики" })).toHaveCount(0);
  await page.goto("/students");
  await expect(page.getByText("Страница не найдена")).toBeVisible();
});

test("куратор видит учеников и курсы, но не меняет курсы и не управляет пользователями", async ({ page }) => {
  const email = uniqueEmail("curator");
  await createCurator(page, email, "curator123");

  // Ученик регистрируется — куратор должен его увидеть
  const studentEmail = uniqueEmail("pupil");
  await register(page, "Ученик Для Куратора", studentEmail, "password123");
  await logout(page);

  await login(page, email, "curator123");
  await page.goto(`/students?q=${encodeURIComponent(studentEmail)}`);
  await expect(page.getByRole("heading", { name: "Ученики" })).toBeVisible();
  await expect(page.getByText(studentEmail)).toBeVisible();

  await page.goto("/courses");
  await expect(page.getByRole("heading", { name: "Курсы" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Добавить курс" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Изменить курс" })).toHaveCount(0);

  await page.goto("/users");
  await expect(page.getByText("Страница не найдена")).toBeVisible();
});
