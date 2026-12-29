import "server-only";
import { db } from "@/lib/db";
import { APP_NAME } from "@/lib/config";
import { formatMoney } from "@/lib/format";
import { leadStatusLabel } from "@/lib/leads";
import { groupLabel, recipientsFor, type GroupChoice } from "@/lib/mailing";
import { MAILING_GROUPS, MAX_BODY, MAX_SUBJECT, isMailingGroup, unknownCourse } from "@/lib/mailing-text";
import { knowledgeText, styleText } from "@/lib/knowledge";
import { runAgent, type AiTool } from "@/lib/ai";
import { maskContacts } from "@/lib/ai/mask";

// Помощник эксперта в боте школы (модуль автоматизации, урок 3).
// 1) Рассылка одной фразой: «напомни про старт курса тем, кто не оплатил».
// 2) Ответ на новую заявку.
// ИИ только находит данные и пишет черновик. Отправляет всегда человек — кнопкой.
// Имена, почты и телефоны в нейросеть не уходят: обращение по имени подставляет сервис.

export type MailingDraft = { choice: GroupChoice; subject: string; body: string };

function groupTools(): AiTool[] {
  return [
    {
      name: "list_groups",
      description: "Список групп для рассылки и сколько человек в каждой",
      inputSchema: { type: "object", properties: {} },
      run: async () => {
        const keys = ["all_students", "leads_unpaid", "bookings_tomorrow"] as const;
        const counts = await Promise.all(keys.map((key) => recipientsFor({ key }).then((r) => r.length)));
        const groups: { group: string; label: string; people: number | string }[] = keys.map((key, i) => ({
          group: key,
          label: MAILING_GROUPS[key],
          people: counts[i],
        }));
        groups.push({ group: "course_students", label: "Ученики конкретного курса", people: "смотри list_courses" });
        return groups;
      },
    },
    {
      name: "list_courses",
      description: "Курсы школы: id, название, сколько учеников оплатили",
      inputSchema: { type: "object", properties: {} },
      run: async () => {
        const courses = await db.course.findMany({ orderBy: { title: "asc" }, select: { id: true, title: true } });
        return Promise.all(
          courses.map(async (c) => ({ courseId: c.id, title: c.title, students: (await recipientsFor({ key: "course_students", courseId: c.id })).length })),
        );
      },
    },
    {
      name: "school_info",
      description: "Факты о школе: курсы, цены, правила, частые вопросы. Используй только эти факты",
      inputSchema: { type: "object", properties: {} },
      run: () => knowledgeText(),
    },
  ];
}

// ─── Учебный ИИ: простые правила вместо нейросети ───────────────────────

const lower = (s: string) => s.toLowerCase();

async function demoMailing(request: string): Promise<MailingDraft | string> {
  const text = lower(request);
  const courses = await db.course.findMany({ select: { id: true, title: true } });
  const missing = unknownCourse(request, courses.map((c) => c.title));
  if (missing) {
    const list = courses.slice(0, 10).map((c) => `• ${c.title}`).join("\n");
    return `В каталоге нет курса «${missing}», поэтому рассылку не делаю. Есть такие курсы:\n${list}`;
  }
  const course = courses.find((c) => text.includes(lower(c.title)));
  let choice: GroupChoice = { key: "all_students" };
  if (/не оплат|заявк|не купил/.test(text)) choice = { key: "leads_unpaid" };
  else if (/завтра|консультац|запис/.test(text)) choice = { key: "bookings_tomorrow" };
  else if (course) choice = { key: "course_students", courseId: course.id };

  const topic = request
    .replace(/^(пожалуйста,?\s*)?(напомни|напиши|сообщи|расскажи|отправь|сделай рассылку)\s*(всем|про|о|об|что)?\s*/i, "")
    .replace(/,?\s*(тем|всем|ученикам|людям),?\s*(кто|которые).*$/i, "")
    .trim();
  const what = topic ? topic.charAt(0).toUpperCase() + topic.slice(1) : "Новости школы";
  const subject = /напомн/i.test(request) ? `Напоминание: ${topic || "важное"}` : what;
  return {
    choice,
    subject: subject.slice(0, MAX_SUBJECT),
    body: `Хотим напомнить: ${topic || "у нас есть новости"}.\n\nЕсли остались вопросы — просто ответьте на это письмо, мы на связи.`,
  };
}

// ─── Рассылка одной фразой ──────────────────────────────────────────────

export async function draftMailingFromRequest(
  request: string,
  userId: string,
  previous?: { subject: string; body: string },
): Promise<{ ok: true; draft: MailingDraft; label: string } | { ok: false; error: string }> {
  let draft: MailingDraft | null = null;
  const style = await styleText();

  const result = await runAgent({
    purpose: "mailing_draft",
    userId,
    system: [
      `Ты помощник эксперта онлайн-школы «${APP_NAME}». Эксперт просит сделать рассылку.`,
      "1) Пойми, кому писать: вызови list_groups (и list_courses, если речь о конкретном курсе).",
      "2) Если нужны факты о курсах, ценах или правилах — вызови school_info. Не выдумывай даты, цены и обещания, которых нет в запросе или в school_info.",
      "Если эксперт называет курс, которого нет в list_courses, не делай рассылку: ответь текстом, что такого курса в каталоге нет, и перечисли, какие есть.",
      "3) Напиши письмо и вызови propose_mailing.",
      "Письмо: тема до 80 символов, текст 2–6 коротких абзацев. Не начинай с приветствия и не подписывайся — приветствие по имени и подпись добавятся сами.",
      `Стиль школы: ${style}`,
    ].join("\n"),
    messages: [
      {
        role: "user",
        text: previous
          ? `Просьба эксперта: ${request}\n\nПредыдущий вариант не подошёл, напиши по-другому.\nТема была: ${previous.subject}\nТекст был: ${previous.body}`
          : `Просьба эксперта: ${request}`,
      },
    ],
    tools: [
      ...groupTools(),
      {
        name: "propose_mailing",
        description: "Предложить черновик рассылки эксперту",
        inputSchema: {
          type: "object",
          properties: {
            group: { type: "string", enum: Object.keys(MAILING_GROUPS) },
            courseId: { type: "string", description: "Только для группы course_students" },
            subject: { type: "string" },
            body: { type: "string" },
          },
          required: ["group", "subject", "body"],
        },
        final: true,
        run: async (input) => {
          const group = input.group;
          if (!isMailingGroup(group)) throw new Error("Неизвестная группа");
          const courseId = typeof input.courseId === "string" ? input.courseId : null;
          if (group === "course_students" && !(courseId && (await db.course.findUnique({ where: { id: courseId } })))) {
            throw new Error("Нужен courseId существующего курса");
          }
          draft = {
            choice: { key: group, courseId: group === "course_students" ? courseId : null },
            subject: String(input.subject ?? "").trim().slice(0, MAX_SUBJECT),
            body: String(input.body ?? "").trim().slice(0, MAX_BODY),
          };
          return "Черновик принят";
        },
      },
    ],
    demo: async () => {
      const made = await demoMailing(request);
      if (typeof made === "string") return { ok: true, text: made, toolCalls: [], usage: { input: 0, output: 0 } };
      draft = made;
      return { ok: true, text: "", toolCalls: [{ name: "propose_mailing", input: {} }], usage: { input: 0, output: 0 } };
    },
  });

  if (!result.ok) return { ok: false, error: result.error };
  const ready = draft as MailingDraft | null;
  // ИИ не стал делать рассылку и объяснил почему (например, такого курса нет) — показываем его ответ
  if (!ready && result.text.trim()) return { ok: false, error: result.text.trim().slice(0, 1500) };
  if (!ready || !ready.subject || !ready.body) return { ok: false, error: "Не получилось составить рассылку. Попробуйте сказать по-другому: кому и о чём написать." };
  return { ok: true, draft: ready, label: await groupLabel(ready.choice) };
}

// ─── Ответ на заявку ────────────────────────────────────────────────────

export async function draftLeadReply(leadId: string, userId: string, previous?: string): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const lead = await db.lead.findUnique({
    where: { id: leadId },
    include: {
      course: { select: { title: true, price: true, description: true } },
      comments: { where: { authorId: null }, orderBy: { createdAt: "asc" }, select: { text: true } },
    },
  });
  if (!lead) return { ok: false, error: "Заявка не найдена" };
  // В нейросеть — только курс и вопрос клиента, без имени и контактов
  const question = maskContacts(lead.comments.map((c) => c.text).join("\n")).slice(0, 1500);
  const facts = [
    lead.course ? `Курс из заявки: ${lead.course.title}, ${formatMoney(lead.course.price.toNumber())}` : "Курс в заявке не выбран",
    `Статус заявки: ${leadStatusLabel(lead.status)}`,
    question ? `Вопрос клиента: ${question}` : "Клиент вопросов не оставил",
  ].join("\n");
  const style = await styleText();

  const result = await runAgent({
    purpose: "lead_reply",
    userId,
    system: [
      `Ты помогаешь эксперту онлайн-школы «${APP_NAME}» ответить человеку, который оставил заявку.`,
      "Напиши короткое личное письмо: поблагодари за заявку, ответь на вопрос клиента (если он есть), предложи следующий шаг — созвон или ссылку на курс.",
      "Факты о курсах и правилах бери только из school_info. Если ответа там нет — так и скажи и предложи уточнить на созвоне. Не выдумывай цены, скидки и даты.",
      "Не начинай с приветствия и не подписывайся — их добавит сервис. Верни только текст письма.",
      `Стиль школы: ${style}`,
    ].join("\n"),
    messages: [{ role: "user", text: previous ? `${facts}\n\nПредыдущий вариант не подошёл, напиши по-другому:\n${previous}` : facts }],
    tools: groupTools().filter((t) => t.name === "school_info"),
    demo: async () => {
      const course = lead.course;
      const text = [
        `Спасибо за заявку${course ? ` на курс «${course.title}»` : ""}!`,
        course ? `Стоимость обучения — ${formatMoney(course.price.toNumber())}.${course.description ? ` ${course.description.slice(0, 200)}` : ""}` : "Расскажите, что вам интересно, — поможем выбрать курс.",
        question ? "На ваш вопрос подробно ответим на коротком созвоне." : "",
        "Когда вам удобно созвониться на 15 минут? Ответьте на это письмо — подберём время.",
      ]
        .filter(Boolean)
        .join("\n\n");
      return { ok: true, text, toolCalls: [], usage: { input: 0, output: 0 } };
    },
  });
  if (!result.ok) return { ok: false, error: result.error };
  const text = result.text.trim().slice(0, MAX_BODY);
  if (!text) return { ok: false, error: "Не получилось подготовить ответ. Попробуйте ещё раз." };
  return { ok: true, text };
}
