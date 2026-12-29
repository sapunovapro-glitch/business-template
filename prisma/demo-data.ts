// Тестовые данные для проверки сервиса в облаке GitHub: придуманные ученики, курсы и т.п.
// Запуск: npm run db:demo
// Работает, только если в .env стоит DEMO_DATA="true" (так настроено в облачной среде).
// На рабочем сервере тестовые данные не создаются.
// Безопасно запускать повторно: уже существующие записи не дублируются.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

// Пароль всех тестовых пользователей
const DEMO_PASSWORD = "test12345";

const DEMO_USERS = [
  { email: "anna@example.com", name: "Анна Смирнова", role: "client" },
  { email: "oleg@example.com", name: "Олег Петров", role: "client" },
  { email: "maria@example.com", name: "Мария Куратор", role: "manager" },
];

async function upsertUser(user: { email: string; name: string; role: string }) {
  const existing = await db.user.findUnique({ where: { email: user.email }, select: { id: true } });
  if (existing) return existing.id;
  const id = randomUUID();
  await db.$transaction([
    db.user.create({ data: { id, email: user.email, name: user.name, role: user.role, emailVerified: true } }),
    db.account.create({
      data: { id: randomUUID(), userId: id, accountId: id, providerId: "credential", password: await hashPassword(DEMO_PASSWORD) },
    }),
  ]);
  return id;
}

async function main() {
  if (process.env.DEMO_DATA !== "true") {
    console.log("Тестовые данные не созданы: в .env нет DEMO_DATA=\"true\".");
    return;
  }

  for (const user of DEMO_USERS) await upsertUser(user);

  // Тестовые данные новых разделов добавляйте ниже — так, чтобы повторный запуск не создавал дублей.

  // Курсы (урок 2). У каждого постоянный id — повторный запуск не создаёт копий
  const courses = [
    { id: "demo-course-smm", title: "SMM с нуля", description: "Ведение соцсетей для экспертов: контент-план, оформление, первые клиенты", price: 15000, durationWeeks: 6 },
    { id: "demo-course-figma", title: "Дизайн в Figma", description: "Макеты сайтов и соцсетей с нуля", price: 22000, durationWeeks: 8 },
    { id: "demo-course-ai", title: "Нейросети для бизнеса", description: "Как экономить часы работы с помощью нейросетей", price: 9900, durationWeeks: 4 },
    { id: "demo-course-draft", title: "Продажи в переписке", description: "Курс в разработке", price: 12000, durationWeeks: 3, published: false },
  ];
  for (const course of courses) {
    await db.course.upsert({ where: { id: course.id }, update: {}, create: course });
  }

  // Каталог (урок 9): направления, форматы и ещё два курса, чтобы было что фильтровать
  const directions = [
    { id: "demo-dir-marketing", title: "Маркетинг", position: 0 },
    { id: "demo-dir-design", title: "Дизайн", position: 1 },
    { id: "demo-dir-ai", title: "Нейросети", position: 2 },
  ];
  for (const d of directions) {
    const exists = await db.direction.findFirst({ where: { OR: [{ id: d.id }, { title: d.title }] } });
    if (!exists) await db.direction.create({ data: d });
  }
  const catalogCourses = [
    { id: "demo-course-target", title: "Таргетированная реклама", description: "Настройка рекламы в соцсетях: от первой кампании до стабильных заявок", price: 7900, durationWeeks: 3, format: "recorded" },
    { id: "demo-course-brand", title: "Личный бренд эксперта", description: "Упаковка эксперта: позиционирование, визуальный стиль, продающий профиль", price: 35000, durationWeeks: 10, format: "mentoring" },
  ];
  for (const course of catalogCourses) {
    await db.course.upsert({ where: { id: course.id }, update: {}, create: course });
  }
  // Направления ставим только тем демо-курсам, у которых их ещё нет — правки эксперта не перезаписываем
  const courseDirections: [string, string][] = [
    ["demo-course-smm", "demo-dir-marketing"],
    ["demo-course-target", "demo-dir-marketing"],
    ["demo-course-figma", "demo-dir-design"],
    ["demo-course-brand", "demo-dir-design"],
    ["demo-course-ai", "demo-dir-ai"],
  ];
  for (const [courseId, directionId] of courseDirections) {
    if (await db.direction.findUnique({ where: { id: directionId } })) {
      await db.course.updateMany({ where: { id: courseId, directionId: null }, data: { directionId } });
    }
  }
  await db.course.updateMany({ where: { id: "demo-course-ai", format: "online" }, data: { format: "recorded" } });

  // Онлайн-запись (урок 5): виды консультаций и рабочие часы пн–пт 10:00–18:00
  const types = [
    { id: "demo-type-intro", title: "Знакомство", description: "Бесплатная встреча: обсудим ваши цели и подберём курс", durationMinutes: 30, price: 0 },
    { id: "demo-type-review", title: "Разбор проекта", description: "Разберём ваш проект и составим план действий", durationMinutes: 60, price: 5000 },
  ];
  for (const type of types) {
    await db.consultationType.upsert({ where: { id: type.id }, update: {}, create: type });
  }
  if ((await db.workingHours.count()) === 0) {
    await db.workingHours.createMany({
      data: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startMinute: 10 * 60, endMinute: 18 * 60 })),
    });
  }

  // Уроки курса «SMM с нуля» (урок 6). Анна уже оплатила курс — у неё он открыт в кабинете
  const lessons = [
    { id: "demo-lesson-1", position: 1, title: "С чего начать: цели и аудитория", content: "Определите, для кого ваш блог и какую задачу он решает.\n\nЗадание: опишите трёх своих идеальных клиентов." },
    { id: "demo-lesson-2", position: 2, title: "Контент-план на месяц", content: "Соберите 12 тем для постов по шаблону из материалов урока." },
    { id: "demo-lesson-3", position: 3, title: "Оформление профиля", content: "Шапка, аватар и закреплённые посты — первое, что видит клиент." },
  ];
  for (const lesson of lessons) {
    await db.lesson.upsert({ where: { id: lesson.id }, update: {}, create: { ...lesson, courseId: "demo-course-smm" } });
  }
  const anna = await db.user.findUnique({ where: { email: "anna@example.com" }, select: { id: true } });
  if (anna) {
    await db.order.upsert({
      where: { id: "demo-order-anna-smm" },
      update: {},
      create: {
        id: "demo-order-anna-smm",
        userId: anna.id,
        courseId: "demo-course-smm",
        title: "SMM с нуля",
        amount: 15000,
        status: "paid",
        provider: "demo",
        providerPaymentId: "demo-demo-order-anna-smm",
        paidAt: new Date(),
      },
    });
  }

  // Заявки (урок 7): часть назначена куратору Марии
  const maria = await db.user.findUnique({ where: { email: "maria@example.com" }, select: { id: true } });
  const leads = [
    { id: "demo-lead-1", name: "Ирина Ковалёва", phone: "79001110001", source: "site", status: "new", courseId: "demo-course-smm" },
    { id: "demo-lead-2", name: "Пётр Соколов", phone: "79001110002", source: "webinar", status: "consultation", courseId: "demo-course-figma", assigneeId: maria?.id },
    { id: "demo-lead-3", name: "Елена Морозова", phone: "79001110003", source: "telegram", status: "awaiting_payment", courseId: "demo-course-ai", assigneeId: maria?.id },
    { id: "demo-lead-4", name: "Дмитрий Орлов", phone: "79001110004", source: "call", status: "rejected" },
  ];
  for (const lead of leads) {
    await db.lead.upsert({ where: { id: lead.id }, update: {}, create: lead });
  }
  // Модуль автоматизации, урок 2: у тестовых заявок есть почта — чтобы было кому сделать рассылку.
  // Адреса на example.com — учебные, настоящим людям письма не уйдут. Почту, которую уже вписали руками, не трогаем.
  const leadEmails: Record<string, string> = {
    "demo-lead-1": "irina@example.com",
    "demo-lead-2": "petr@example.com",
    "demo-lead-3": "elena@example.com",
    "demo-lead-4": "dmitry@example.com",
  };
  for (const [id, email] of Object.entries(leadEmails)) {
    await db.lead.updateMany({ where: { id, email: "" }, data: { email } });
  }

  // Модуль автоматизации, урок 3: пример базы знаний для ИИ. Эксперт заменит на свои правила
  const knowledge = [
    { id: "demo-kb-style", kind: "style", title: "Как мы общаемся", content: "На «вы», тепло и по делу. Без канцелярита и восклицательных знаков в каждом предложении." },
    { id: "demo-kb-refund", kind: "rules", title: "Возврат денег", content: "Вернём деньги в течение 14 дней после оплаты, если пройдено не больше двух уроков. Решение о возврате принимает эксперт." },
    { id: "demo-kb-access", kind: "faq", title: "Когда откроется доступ к курсу", content: "Сразу после оплаты: курс появится в разделе «Мои курсы» личного кабинета." },
    { id: "demo-kb-schedule", kind: "faq", title: "Во сколько занятия", content: "Живые занятия — по понедельникам и четвергам в 19:00 по Москве. Записи появляются в кабинете на следующий день." },
  ];
  for (const entry of knowledge) {
    await db.knowledgeEntry.upsert({ where: { id: entry.id }, update: {}, create: entry });
  }

  // Модуль автоматизации, урок 4: пример переписки в боте продаж — чтобы раздел «Диалоги» не был пустым
  const smm = await db.course.findFirst({ where: { title: "SMM с нуля" }, select: { id: true } });
  const demoChat = await db.botContact.upsert({
    where: { bot_chatId: { bot: "sales", chatId: "demo-chat-1" } },
    update: {},
    create: {
      bot: "sales",
      chatId: "demo-chat-1",
      name: "Ольга",
      username: "olga_demo",
      consentAt: new Date(),
      mailingConsentAt: new Date(),
      paymentCourseId: smm?.id ?? null,
    },
  });
  if ((await db.botMessage.count({ where: { contactId: demoChat.id } })) === 0) {
    const dialog: [string, string][] = [
      ["client", "Здравствуйте! Сколько стоит курс по SMM?"],
      ["bot", "«SMM с нуля» — 15 000 ₽. Ведение соцсетей для экспертов: контент-план, оформление, первые клиенты.\n\nХотите на этот курс? Напишите «беру»."],
      ["client", "А подойдёт новичку?"],
      ["bot", "Да, курс рассчитан на тех, кто начинает с нуля. Можно оставить телефон — эксперт расскажет подробнее."],
    ];
    const start = Date.now() - dialog.length * 60_000;
    for (const [i, [role, text]] of dialog.entries()) {
      await db.botMessage.create({ data: { contactId: demoChat.id, role, text, createdAt: new Date(start + i * 60_000) } });
    }
  }

  // Модуль автоматизации, урок 5: пример вопроса ученика куратору
  const demoStudent = await db.user.findFirst({ where: { role: "client", email: { endsWith: "@example.com" } }, orderBy: { createdAt: "asc" } });
  if (demoStudent && (await db.supportQuestion.count({ where: { userId: demoStudent.id } })) === 0) {
    await db.supportQuestion.create({
      data: { userId: demoStudent.id, text: "Можно перенести консультацию на следующую неделю? На этой не получается.", kind: "question" },
    });
  }

  console.log(`Тестовые данные готовы. Пароль тестовых пользователей: ${DEMO_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
