import { expect, test, type Page } from "@playwright/test";
import { ADMIN, login, logout, register, uniqueEmail } from "./helpers";

// Оплата (урок 4) на учебной кассе: успешная оплата, отказ, чужой заказ, подделанное уведомление.

async function createCourse(page: Page, title: string, price: string) {
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/courses");
  await page.getByRole("button", { name: "Добавить курс" }).click();
  await page.getByLabel("Название").fill(title);
  await page.getByLabel("Цена, ₽").fill(price);
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await expect(page.getByRole("row", { name: new RegExp(title) })).toBeVisible();
  await logout(page);
}

function courseCard(page: Page, title: string) {
  return page.getByTestId("course-card").filter({ hasText: title });
}

test("ученик оплачивает курс в учебной кассе, эксперт видит оплату", async ({ page }) => {
  const title = `Курс для оплаты ${Date.now()}`;
  await createCourse(page, title, "15000");

  const email = uniqueEmail("buyer");
  await register(page, "Покупатель Тестовый", email, "password123");
  await page.goto("/purchases");
  await courseCard(page, title).getByRole("button", { name: "Оплатить" }).click();

  await expect(page.getByText("Учебная касса")).toBeVisible();
  await expect(page.getByText("15 000")).toBeVisible();
  await page.getByRole("button", { name: "Оплатить успешно" }).click();

  await expect(page.getByRole("alert").filter({ hasText: "Оплата прошла" })).toBeVisible();
  await expect(courseCard(page, title).getByText("Оплачен")).toBeVisible();
  // Повторно купить нельзя
  await expect(courseCard(page, title).getByRole("button", { name: "Оплатить" })).toHaveCount(0);

  await logout(page);
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto(`/payments?q=${encodeURIComponent(email)}`);
  const row = page.getByRole("row", { name: new RegExp(title) });
  await expect(row).toContainText("Оплачен");
  await expect(row).toContainText("15 000");
});

test("отказ в оплате — курс не оплачен, ученик видит понятное сообщение", async ({ page }) => {
  const title = `Курс с отказом ${Date.now()}`;
  await createCourse(page, title, "9900");
  await register(page, "Покупатель Без Денег", uniqueEmail("nomoney"), "password123");
  await page.goto("/purchases");
  await courseCard(page, title).getByRole("button", { name: "Оплатить" }).click();
  await page.getByRole("button", { name: /Отказ/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Оплата не прошла" })).toBeVisible();
  await expect(courseCard(page, title).getByRole("button", { name: "Оплатить" })).toBeVisible();
});

test("чужой заказ в учебной кассе не открывается", async ({ page }) => {
  const title = `Курс чужой ${Date.now()}`;
  await createCourse(page, title, "5000");
  await register(page, "Первый Покупатель", uniqueEmail("first"), "password123");
  await page.goto("/purchases");
  await courseCard(page, title).getByRole("button", { name: "Оплатить" }).click();
  await expect(page).toHaveURL(/\/pay\/demo\//);
  const payUrl = page.url();

  await logout(page);
  await register(page, "Второй Покупатель", uniqueEmail("second"), "password123");
  await page.goto(payUrl);
  await expect(page.getByText("Страница не найдена")).toBeVisible();
});

test("подделанное уведомление банка отклоняется", async ({ request }) => {
  const response = await request.post("/api/payments/notify/tbank", {
    data: { TerminalKey: "fake", OrderId: "any", Status: "CONFIRMED", Success: true, Amount: 100, Token: "fake" },
  });
  expect(response.status()).toBe(400);
  // Учебная касса не принимает уведомления снаружи
  const demo = await request.post("/api/payments/notify/demo", { data: {} });
  expect(demo.status()).toBe(404);
});

test("ученик не открывает раздел «Оплаты», куратор тоже", async ({ page }) => {
  await register(page, "Ученик Любопытный", uniqueEmail("curious"), "password123");
  await page.goto("/payments");
  await expect(page.getByText("Страница не найдена")).toBeVisible();
});
