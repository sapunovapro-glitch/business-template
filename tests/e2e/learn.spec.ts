import { expect, test } from "@playwright/test";
import { ADMIN, login, logout, register, uniqueEmail } from "./helpers";

// Кабинет ученика и уроки (урок 6): уроки и материалы открываются только после оплаты.

test("уроки открываются только после оплаты, прогресс сохраняется, чужой не откроет", async ({ page }) => {
  // Длинный сценарий: эксперт, два ученика, оплата — даём ему больше времени
  test.setTimeout(90_000);
  const title = `Курс с уроками ${Date.now()}`;

  // Эксперт: курс, два урока, материал к первому
  await login(page, ADMIN.email, ADMIN.password);
  await page.goto("/courses");
  await page.getByRole("button", { name: "Добавить курс" }).click();
  await page.getByLabel("Название").fill(title);
  await page.getByLabel("Цена, ₽").fill("7000");
  await page.getByRole("button", { name: "Добавить", exact: true }).click();
  await page.getByRole("link", { name: `Уроки курса «${title}»` }).click();

  for (const [name, text] of [
    ["Первый урок", "Текст первого урока"],
    ["Второй урок", "Текст второго урока"],
  ]) {
    await page.getByRole("button", { name: "Добавить урок" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Название").fill(name);
    await dialog.getByLabel("Видео").fill("https://rutube.ru/video/abc123/");
    await dialog.getByLabel("Текст урока").fill(text);
    await dialog.getByRole("button", { name: "Сохранить" }).click();
    await expect(page.getByTestId("lesson-row").filter({ hasText: name })).toBeVisible();
  }
  // Чужой сайт вместо видео не принимается
  await page.getByRole("button", { name: "Добавить урок" }).click();
  await page.getByRole("dialog").getByLabel("Название").fill("Плохое видео");
  await page.getByRole("dialog").getByLabel("Видео").fill("https://evil.example.com/video");
  await page.getByRole("dialog").getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText(/Нужна ссылка https с Kinescope/)).toBeVisible();
  await page.keyboard.press("Escape");

  await page
    .getByTestId("lesson-row")
    .filter({ hasText: "Первый урок" })
    .locator("input[type=file]")
    .setInputFiles({ name: "рабочая-тетрадь.txt", mimeType: "text/plain", buffer: Buffer.from("задания урока") });
  await expect(page.getByRole("link", { name: "рабочая-тетрадь.txt" })).toBeVisible();
  await logout(page);

  // Ученик: курс закрыт, покупает, проходит урок
  await register(page, "Ученик Учится", uniqueEmail("learner"), "password123");
  await page.goto("/learn");
  await expect(page.getByText(title)).toBeVisible();
  await page.goto("/purchases");
  await page.getByTestId("course-card").filter({ hasText: title }).getByRole("button", { name: "Оплатить" }).click();
  await page.getByRole("button", { name: "Оплатить успешно" }).click();
  await page.getByRole("link", { name: "Перейти к урокам" }).click();

  await page.getByRole("link", { name: /Первый урок/ }).click();
  await expect(page.getByText("Текст первого урока")).toBeVisible();
  await expect(page.locator("iframe")).toHaveAttribute("src", "https://rutube.ru/play/embed/abc123");
  const lessonUrl = page.url();
  const materialHref = await page.getByRole("link", { name: "рабочая-тетрадь.txt" }).getAttribute("href");
  const own = await page.request.get(materialHref!);
  expect(await own.text()).toBe("задания урока");

  await page.getByRole("button", { name: "Отметить пройденным" }).click();
  await expect(page.getByRole("button", { name: "Пройден" })).toBeVisible();
  await page.goto("/learn");
  await expect(page.getByTestId("my-course").filter({ hasText: title })).toContainText("Пройдено 1 из 2");

  // Другой ученик без оплаты: ни урок, ни материал не открываются
  await logout(page);
  await register(page, "Ученик Без Оплаты", uniqueEmail("freeloader"), "password123");
  await page.goto(lessonUrl);
  await expect(page.getByText("Страница не найдена")).toBeVisible();
  const foreign = await page.request.get(materialHref!);
  expect(foreign.status()).toBe(404);
});
