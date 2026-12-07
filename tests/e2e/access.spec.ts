import { expect, test } from "@playwright/test";
import { ADMIN, login, logout, register, uniqueEmail } from "./helpers";

// Проверки из чек-листа приёмки: вход, роли и доступ к чужим данным.

test("без входа внутренние страницы недоступны", async ({ page }) => {
  await page.goto("/users");
  await expect(page).toHaveURL(/\/login\?next=%2Fusers/);
});

test("неверный пароль не пускает", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Почта").fill(ADMIN.email);
  await page.getByLabel("Пароль").fill("wrong-password");
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByText("Неверная почта или пароль")).toBeVisible();
});

test("владелец видит обзор и раздел пользователей", async ({ page }) => {
  await login(page, ADMIN.email, ADMIN.password);
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible();
  await page.goto(`/users?q=${encodeURIComponent(ADMIN.email)}`);
  await expect(page.getByRole("heading", { name: "Пользователи" })).toBeVisible();
  await expect(page.getByText(ADMIN.email)).toBeVisible();
});

test("клиент не может открыть админские разделы даже по прямой ссылке", async ({ page }) => {
  await register(page, "Клиент Тестовый", uniqueEmail("client"), "password123");
  await expect(page.getByRole("link", { name: "Пользователи" })).toHaveCount(0);
  for (const path of ["/users", "/audit", "/dashboard"]) {
    await page.goto(path);
    await expect(page.getByText("Страница не найдена")).toBeVisible();
  }
});

test("клиент не может скачать чужой файл, подставив его номер в адрес", async ({ page, request }) => {
  // Первый клиент загружает файл
  await register(page, "Клиент Один", uniqueEmail("one"), "password123");
  await page.goto("/files");
  await page.getByTestId("file-input").setInputFiles({
    name: "договор.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("секретный договор"),
  });
  await expect(page.getByText("договор.txt")).toBeVisible();
  const href = await page.getByRole("link", { name: "Скачать" }).first().getAttribute("href");
  expect(href).toMatch(/^\/api\/files\//);

  // Владелец файла может скачать
  const own = await page.request.get(href!);
  expect(own.status()).toBe(200);
  expect(await own.text()).toBe("секретный договор");

  // Второй клиент — нет
  await logout(page);
  await register(page, "Клиент Два", uniqueEmail("two"), "password123");
  const foreign = await page.request.get(href!);
  expect(foreign.status()).toBe(404);
  await page.goto("/files");
  await expect(page.getByText("договор.txt")).toHaveCount(0);

  // Без входа — тоже нет
  const anonymous = await request.get(href!);
  expect(anonymous.status()).toBe(401);
});

test("владелец добавляет сотрудника, блокирует его — и тот больше не может войти", async ({ page }) => {
  const email = uniqueEmail("manager");
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/users");
  await page.getByRole("button", { name: "Добавить пользователя" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Имя").fill("Менеджер Тестовый");
  await dialog.getByLabel("Почта").fill(email);
  await dialog.getByLabel("Пароль").fill("manager123");
  await dialog.getByRole("button", { name: "Добавить" }).click();
  await expect(page.getByText("Пользователь добавлен")).toBeVisible();

  // Менеджер входит и видит обзор, но не пользователей
  await logout(page);
  await login(page, email, "manager123");
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto("/users");
  await expect(page.getByText("Страница не найдена")).toBeVisible();

  // Владелец блокирует менеджера
  await logout(page);
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto(`/users?q=${encodeURIComponent(email)}`);
  await page.getByRole("button", { name: "Действия" }).click();
  await page.getByRole("menuitem", { name: "Заблокировать" }).click();
  await expect(page.getByText("Пользователь заблокирован")).toBeVisible();

  // Заблокированный не может войти
  await logout(page);
  await page.goto("/login");
  await page.getByLabel("Почта").fill(email);
  await page.getByLabel("Пароль").fill("manager123");
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByText("Учётная запись заблокирована")).toBeVisible();
});
