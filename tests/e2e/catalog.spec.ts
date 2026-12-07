import { expect, test } from "@playwright/test";
import { ADMIN, login } from "./helpers";

// Каталог (урок 9): открыт без входа, фильтры в адресе, скрытые курсы не видны,
// эксперт загружает курсы из Excel (CSV).

test("каталог открывается без входа, фильтры работают и сохраняются в адресе", async ({ page }) => {
  await page.goto("/catalog");
  await expect(page.getByRole("heading", { name: "Курсы" })).toBeVisible();
  await expect(page.getByTestId("catalog-card").first()).toBeVisible();
  // Черновик не виден
  await expect(page.getByText("Продажи в переписке")).toHaveCount(0);

  await page.getByLabel("Формат").selectOption({ label: "С наставником" });
  await page.getByRole("button", { name: "Показать" }).click();
  await expect(page).toHaveURL(/format=mentoring/);
  const cards = page.getByTestId("catalog-card");
  await expect(cards.first()).toContainText("С наставником");
  for (const card of await cards.all()) await expect(card).toContainText("С наставником");

  // Ссылкой с фильтрами можно поделиться — открываем её заново
  await page.goto("/catalog?q=figma");
  await expect(page.getByTestId("catalog-card")).toHaveCount(1);
  await expect(page.getByTestId("catalog-card")).toContainText("Дизайн в Figma");
});

test("страница курса: программа и кнопка заявки; скрытый курс — «не найдено»", async ({ page }) => {
  await page.goto("/catalog/demo-course-smm");
  await expect(page.getByRole("heading", { name: "SMM с нуля" })).toBeVisible();
  await expect(page.getByTestId("catalog-program")).toContainText("Контент-план на месяц");
  await page.getByRole("link", { name: "Оставить заявку" }).click();
  await expect(page).toHaveURL(/\/request\?course=demo-course-smm/);

  const response = await page.goto("/catalog/demo-course-draft");
  expect(response?.status()).toBe(404);
});

test("«Купить курс» без входа ведёт на вход", async ({ page }) => {
  await page.goto("/catalog/demo-course-smm");
  await page.getByRole("link", { name: "Купить курс" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fpurchases/);
});

test("эксперт загружает курсы из Excel без дублей", async ({ page }) => {
  const title = `Курс из Excel ${Date.now()}`;
  const csv = `﻿Название;Описание;Цена;Длительность;Направление;Формат\n${title};Описание из файла;12 500;5;Маркетинг;В записи\n;Без названия;100;;;\n`;
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/courses");

  for (const expected of ["Добавлено: 1", "Добавлено: 0"]) {
    await page.getByRole("button", { name: "Загрузить из Excel" }).click();
    await page.getByLabel("Файл CSV с курсами").setInputFiles({ name: "courses.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    const report = page.getByTestId("courses-import-report");
    await expect(report).toContainText(expected);
    await expect(report).toContainText("Строка 3");
    await page.keyboard.press("Escape");
  }

  await page.goto(`/catalog?q=${encodeURIComponent(title)}`);
  const card = page.getByTestId("catalog-card");
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("12 500");
  await expect(card).toContainText("Маркетинг");
  await expect(card).toContainText("В записи");
});

test("эксперт ставит обложку курса, она видна в каталоге без входа", async ({ page, browser }) => {
  // Маленькая картинка PNG 1×1
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/courses?q=Нейросети для бизнеса");
  await page.getByTestId("cover-input-demo-course-ai").setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("Обложка сохранена")).toBeVisible();

  const guest = await browser.newPage();
  const response = await guest.request.get("/api/covers/demo-course-ai");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  // У скрытого курса обложку не отдаём
  expect((await guest.request.get("/api/covers/demo-course-draft")).status()).toBe(404);
  await guest.close();
});
