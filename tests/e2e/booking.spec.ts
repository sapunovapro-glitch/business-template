import { expect, test, type Browser, type Page } from "@playwright/test";
import { ADMIN, login, logout, register, uniqueEmail } from "./helpers";

// Онлайн-запись (урок 5): запись, защита от двойной записи, оплата консультации, доступ.

async function setupSchedule(page: Page, title: string, price: string) {
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/schedule");
  // Работаем все дни круглосуточно, чтобы в тесте всегда было свободное время
  for (let d = 1; d <= 7; d++) {
    await page.locator(`#on${d}`).check();
    await page.locator(`input[name=start${d}]`).fill("00:00");
    await page.locator(`input[name=end${d}]`).fill("24:00");
  }
  await page.getByRole("button", { name: "Сохранить рабочие часы" }).click();
  await expect(page.getByText("Рабочие часы сохранены")).toBeVisible();

  await page.getByRole("button", { name: "Добавить консультацию" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Название").fill(title);
  await dialog.getByLabel("Длительность, минут").fill("30");
  await dialog.getByLabel("Цена, ₽").fill(price);
  await dialog.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByRole("row", { name: new RegExp(title) })).toBeVisible();
  await logout(page);
}

async function openFirstTime(page: Page, title: string) {
  await page.goto("/booking");
  await page.getByTestId("consultation-type").filter({ hasText: title }).getByRole("link", { name: "Выбрать" }).click();
  await page.getByRole("heading", { name: "Выберите день" }).waitFor();
  await page.locator("section").filter({ hasText: "Выберите день" }).getByRole("link").first().click();
  await page.getByRole("heading", { name: "Выберите время" }).waitFor();
  return page.locator("section").filter({ hasText: "Выберите время" }).getByRole("button").first();
}

async function confirmBooking(page: Page) {
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Согласен на обработку/).check();
  await dialog.getByRole("button", { name: "Записаться" }).click();
}

async function newStudent(browser: Browser, name: string) {
  const page = await (await browser.newContext()).newPage();
  await register(page, name, uniqueEmail("student"), "password123");
  return page;
}

test("ученик записывается на бесплатную консультацию, эксперт видит запись", async ({ page }) => {
  const title = `Знакомство ${Date.now()}`;
  await setupSchedule(page, title, "0");

  const email = uniqueEmail("booker");
  await register(page, "Ученик Записывается", email, "password123");
  const time = await openFirstTime(page, title);
  await time.click();
  // Без согласия на обработку данных записаться нельзя
  await expect(page.getByRole("dialog").getByRole("button", { name: "Записаться" })).toBeDisabled();
  await confirmBooking(page);
  await expect(page.getByText("Вы записаны")).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(title) })).toContainText("Предстоит");

  await logout(page);
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto(`/bookings?q=${encodeURIComponent(email)}`);
  await expect(page.getByRole("row", { name: new RegExp(title) })).toBeVisible();
});

test("два ученика не могут занять одно время", async ({ page, browser }) => {
  const title = `Разбор ${Date.now()}`;
  await setupSchedule(page, title, "0");

  const first = await newStudent(browser, "Первый Ученик");
  const second = await newStudent(browser, "Второй Ученик");
  // Оба открыли одно и то же время
  const firstTime = await openFirstTime(first, title);
  const secondTime = await openFirstTime(second, title);
  await expect(firstTime).toHaveText((await secondTime.textContent()) ?? "");

  await firstTime.click();
  await confirmBooking(first);
  await expect(first.getByText("Вы записаны")).toBeVisible();

  // Второй нажимает то же время — сервер не даёт
  await secondTime.click();
  await confirmBooking(second);
  await expect(second.getByText(/уже занято|только что заняли/)).toBeVisible();
  await expect(second.getByText("Записей пока нет.")).toBeVisible();
});

test("платная консультация: запись и оплата в учебной кассе", async ({ page }) => {
  const title = `Платная ${Date.now()}`;
  await setupSchedule(page, title, "5000");
  await register(page, "Ученик Платит", uniqueEmail("payer"), "password123");
  const time = await openFirstTime(page, title);
  await time.click();
  await confirmBooking(page);
  await expect(page).toHaveURL(/\/pay\/demo\//);
  await expect(page.getByText("5 000")).toBeVisible();
  await page.getByRole("button", { name: "Оплатить успешно" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Консультация оплачена" })).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(title) })).toContainText("Оплачена");
});

test("ученик не открывает записи и расписание эксперта", async ({ page }) => {
  await register(page, "Ученик Любопытный", uniqueEmail("nosy"), "password123");
  for (const path of ["/bookings", "/schedule"]) {
    await page.goto(path);
    await expect(page.getByText("Страница не найдена")).toBeVisible();
  }
});
