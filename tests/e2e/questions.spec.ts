import { expect, test } from "@playwright/test";
import { ADMIN, login, logout, register, uniqueEmail } from "./helpers";

// Вопросы учеников куратору (модуль автоматизации, урок 5)

test("ученик спрашивает в кабинете, куратор отвечает, ученик видит ответ", async ({ page }) => {
  const email = uniqueEmail("question-student");
  await register(page, "Ученик С Вопросом", email, "password123");
  await page.goto("/learn");
  const question = `Где найти запись вебинара? ${Date.now()}`;
  await page.getByLabel("Ваш вопрос").fill(question);
  await page.getByRole("button", { name: "Спросить куратора" }).click();
  await expect(page.getByTestId("my-question").filter({ hasText: question })).toContainText("Ждёт ответа");
  await logout(page);

  await login(page, "maria@example.com", "test12345");
  await page.getByRole("link", { name: "Вопросы учеников" }).click();
  const card = page.getByTestId("question").filter({ hasText: question });
  await card.getByLabel("Ответ ученику").fill("Запись — в разделе «Мои курсы», урок 3.");
  await card.getByRole("button", { name: "Ответить" }).click();
  await expect(page.getByTestId("question").filter({ hasText: question })).toHaveCount(0);
  await logout(page);

  await login(page, email, "password123");
  await page.goto("/learn");
  const mine = page.getByTestId("my-question").filter({ hasText: question });
  await expect(mine).toContainText("Отвечен");
  await expect(mine).toContainText("урок 3");
});

test("ученик не открывает вопросы других учеников", async ({ page }) => {
  await register(page, "Ученик Без Доступа", uniqueEmail("question-other"), "password123");
  await page.goto("/questions");
  await expect(page.getByText("Страница не найдена")).toBeVisible();
  await logout(page);
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/questions");
  await expect(page.getByRole("heading", { name: "Вопросы учеников" })).toBeVisible();
});
