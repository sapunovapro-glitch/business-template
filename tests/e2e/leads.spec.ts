import { expect, test, type Page } from "@playwright/test";
import { ADMIN, login, logout, register, uniqueEmail } from "./helpers";

// Учёт заявок (урок 7): заявка с сайта, куратор видит только свои, история, загрузка из Excel, выгрузка.

async function createCurator(page: Page, name: string, email: string) {
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/users");
  await page.getByRole("button", { name: "Добавить пользователя" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Имя").fill(name);
  await dialog.getByLabel("Почта").fill(email);
  await dialog.getByLabel("Пароль").fill("curator123");
  await dialog.getByLabel("Роль", { exact: true }).selectOption({ label: "Куратор" });
  await dialog.getByRole("button", { name: "Добавить" }).click();
  await expect(page.getByText("Пользователь добавлен")).toBeVisible();
  await logout(page);
}

function uniquePhone() {
  return `+7 9${String(Date.now()).slice(-9)}`;
}

test("заявка с сайта попадает к нужному куратору, чужой куратор её не видит, смена статуса — в истории", async ({ page }) => {
  // Длинный сценарий: два куратора, клиент, эксперт
  test.setTimeout(90_000);
  const stamp = Date.now();
  const curatorName = `Куратор Олег ${stamp}`;
  const curatorEmail = uniqueEmail("curator-a");
  const otherEmail = uniqueEmail("curator-b");
  await createCurator(page, curatorName, curatorEmail);
  await createCurator(page, `Куратор Другой ${stamp}`, otherEmail);

  // Клиент оставляет заявку без входа
  const client = `Клиент Сайта ${stamp}`;
  await page.goto("/request");
  await page.getByLabel("Имя").fill(client);
  await page.getByLabel("Телефон").fill(uniquePhone());
  await page.getByLabel("Вопрос").fill("Хочу на курс по SMM");
  // Без согласия на обработку данных форма не отправляется
  await page.getByRole("button", { name: "Отправить заявку" }).click();
  await expect(page.getByText("Заявка отправлена")).toHaveCount(0);
  await page.getByLabel("Согласен на обработку персональных данных").check();
  await page.getByRole("button", { name: "Отправить заявку" }).click();
  await expect(page.getByText("Заявка отправлена")).toBeVisible();

  // Эксперт назначает куратора
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto(`/leads?q=${encodeURIComponent(client)}`);
  const row = page.getByRole("row", { name: new RegExp(client) });
  await expect(row).toContainText("Новая");
  await expect(row).toContainText("Сайт");
  await row.getByRole("link", { name: client }).click();
  await expect(page).toHaveURL(/\/leads\/[a-z0-9]+$/);
  const leadUrl = page.url();
  await expect(page.getByText("Хочу на курс по SMM")).toBeVisible();
  await page.getByLabel("Ответственный").selectOption({ label: curatorName });
  await expect(page.getByText(`Ответственный: ${curatorName}`)).toBeVisible();
  await logout(page);

  // Куратор видит заявку и меняет статус
  await login(page, curatorEmail, "curator123");
  await page.goto("/leads");
  await expect(page.getByRole("link", { name: client })).toBeVisible();
  await page.goto(leadUrl);
  await page.getByLabel("Статус заявки").selectOption({ label: "Консультация" });
  await expect(page.getByText("Статус изменён")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("lead-history")).toContainText("Новая → Консультация");
  await logout(page);

  // Другой куратор — не видит и не открывает по ссылке
  await login(page, otherEmail, "curator123");
  await page.goto("/leads");
  await expect(page.getByRole("link", { name: client })).toHaveCount(0);
  await page.goto(leadUrl);
  await expect(page.getByText("Страница не найдена")).toBeVisible();
});

test("загрузка из Excel не создаёт дублей, выгрузка отдаёт CSV", async ({ page }) => {
  const stamp = Date.now();
  const phoneA = `+7 901 ${String(stamp).slice(-7, -4)}-${String(stamp).slice(-4, -2)}-${String(stamp).slice(-2)}`;
  const phoneB = `+7 902 ${String(stamp).slice(-7, -4)}-${String(stamp).slice(-4, -2)}-${String(stamp).slice(-2)}`;
  const csv = `Имя;Телефон;Источник;Статус\nИмпорт Анна ${stamp};${phoneA};Вебинар;Консультация\nИмпорт Борис ${stamp};${phoneB};Звонок;Новая\nДубль Анна;${phoneA};;\n;123;;`;

  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/leads");
  for (const expected of [2, 0]) {
    await page.getByRole("button", { name: "Загрузить из Excel" }).click();
    await page.getByLabel("Файл CSV").setInputFiles({ name: "заявки.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await expect(page.getByTestId("import-summary")).toContainText(`Будет добавлено: ${expected}`);
    await expect(page.getByTestId("import-summary")).toContainText("Строка 5: нет имени");
    if (expected > 0) {
      await page.getByRole("button", { name: "Загрузить", exact: true }).click();
      await expect(page.getByText(`Загружено заявок: ${expected}`)).toBeVisible();
    } else {
      await expect(page.getByRole("button", { name: "Загрузить", exact: true })).toBeDisabled();
      await page.keyboard.press("Escape");
    }
  }

  const response = await page.request.get(`/leads/export?q=${encodeURIComponent(`Импорт Анна ${stamp}`)}`);
  expect(response.headers()["content-type"]).toContain("text/csv");
  const text = await response.text();
  expect(text.startsWith("﻿")).toBe(true);
  expect(text).toContain("Консультация");
  expect(text).toContain(`Импорт Анна ${stamp}`);
});

test("ученик не открывает заявки и не может их выгрузить", async ({ page }) => {
  await register(page, "Ученик Любопытный", uniqueEmail("nosy-leads"), "password123");
  await page.goto("/leads");
  await expect(page.getByText("Страница не найдена")).toBeVisible();
  const response = await page.request.get("/leads/export");
  expect(response.status()).toBe(404);
});
