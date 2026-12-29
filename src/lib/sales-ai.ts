import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { runAgent, type AgentResult, type AiTool, type ChatMessage } from "@/lib/ai";
import { maskContacts } from "@/lib/ai/mask";
import { APP_NAME } from "@/lib/config";
import { formatMoney } from "@/lib/format";
import { knowledgeText, styleText } from "@/lib/knowledge";
import { siteUrl } from "@/lib/payments";
import { bestKnowledge, detectSalesIntent, findEmail, matchCourse } from "@/lib/sales-text";

// ИИ-консультант в боте продаж (модуль автоматизации, урок 4).
// Отвечает на вопросы о курсах только по базе знаний, даёт ссылку на оплату,
// сохраняет почту и зовёт эксперта, когда сам не справится.
// Что он может сделать в сервисе — только эти четыре инструмента. Больше ничего.

export type SalesReply = {
  text: string;
  // Кнопка со ссылкой на страницу курса (там же оплата)
  payment?: { url: string; title: string };
  // Показать кнопку «Отправить телефон»
  askPhone?: boolean;
  // Позвать эксперта: бот замолкает, отвечает человек
  handoff?: { reason: string };
};

type Contact = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  leadId: string | null;
};

async function publishedCourses() {
  return db.course.findMany({
    where: { published: true },
    orderBy: { title: "asc" },
    select: { id: true, title: true, price: true, description: true },
  });
}

/** Ссылка на оплату: отмечаем в переписке и в заявке, что человек дошёл до оплаты. */
export async function givePaymentLink(contact: Contact, courseId: string): Promise<{ url: string; title: string } | null> {
  const course = await db.course.findFirst({ where: { id: courseId, published: true }, select: { id: true, title: true, price: true } });
  if (!course) return null;
  await db.botContact.update({
    where: { id: contact.id },
    data: { paymentLinkAt: new Date(), paymentCourseId: course.id, remindedAt: null },
  });
  if (contact.leadId) {
    await db.lead.updateMany({
      where: { id: contact.leadId, status: { in: ["new", "consultation"] } },
      data: { status: "awaiting_payment", courseId: course.id, amount: course.price },
    });
  }
  return { url: siteUrl(`/catalog/${course.id}`), title: course.title };
}

export async function saveContactEmail(contact: Contact, email: string): Promise<boolean> {
  const parsed = z.email().max(200).safeParse(email.trim().toLowerCase());
  if (!parsed.success) return false;
  await db.botContact.update({ where: { id: contact.id }, data: { email: parsed.data } });
  if (contact.leadId) await db.lead.updateMany({ where: { id: contact.leadId, email: "" }, data: { email: parsed.data } });
  return true;
}

/** История переписки для нейросети: последние сообщения, контакты спрятаны. */
async function history(contactId: string): Promise<ChatMessage[]> {
  const rows = await db.botMessage.findMany({ where: { contactId }, orderBy: { createdAt: "desc" }, take: 12 });
  const messages: ChatMessage[] = [];
  for (const row of rows.reverse()) {
    const role = row.role === "client" ? "user" : "assistant";
    const text = row.role === "client" ? maskContacts(row.text) : row.text;
    const last = messages.at(-1);
    if (last && last.role === role) last.text += `\n${text}`;
    else messages.push({ role, text });
  }
  while (messages[0]?.role === "assistant") messages.shift();
  return messages;
}

export async function answerClient(contact: Contact, text: string): Promise<SalesReply | null> {
  const reply: SalesReply = { text: "" };
  const hasPhone = Boolean(contact.phone);

  const tools: AiTool[] = [
    {
      name: "send_payment_link",
      description: "Дать человеку кнопку со страницей курса, где можно оплатить. Вызывай, когда человек выбрал курс и готов купить.",
      inputSchema: { type: "object", properties: { courseId: { type: "string", description: "id курса из списка курсов" } }, required: ["courseId"] },
      run: async (input) => {
        const link = await givePaymentLink(contact, String(input.courseId ?? ""));
        if (!link) return { error: "Такого курса нет" };
        reply.payment = link;
        return { ok: true, note: "Кнопка с оплатой появится под твоим ответом сама — ссылку в текст не вставляй." };
      },
    },
    {
      name: "ask_phone",
      description: "Показать кнопку «Отправить телефон», чтобы эксперт мог связаться. Вызывай один раз, когда человек заинтересовался курсом.",
      inputSchema: { type: "object", properties: {} },
      run: async () => {
        if (hasPhone) return { note: "Телефон уже есть, просить не нужно" };
        reply.askPhone = true;
        return { ok: true };
      },
    },
    {
      name: "save_email",
      description: "Сохранить почту, которую человек сам написал в сообщении.",
      inputSchema: { type: "object", properties: { email: { type: "string" } }, required: ["email"] },
      run: async (input) => {
        // Нейросеть видит почту спрятанной, поэтому берём её из сообщения человека
        const email = findEmail(text);
        return (await saveContactEmail(contact, email ?? String(input.email ?? ""))) ? { ok: true } : { error: "Почта не похожа на настоящую" };
      },
    },
    {
      name: "call_expert",
      description:
        "Позвать эксперта-человека. Вызывай, если человек просит человека, спрашивает о скидке, рассрочке, возврате, жалуется, или в базе знаний нет ответа.",
      inputSchema: { type: "object", properties: { reason: { type: "string", description: "Коротко: что нужно человеку" } }, required: ["reason"] },
      run: async (input) => {
        reply.handoff = { reason: String(input.reason ?? "").slice(0, 300) || "Просит эксперта" };
        return { ok: true, note: "Эксперт получит уведомление. Скажи человеку, что эксперт ответит здесь, в этом чате." };
      },
    },
  ];

  const [facts, style, messages] = await Promise.all([knowledgeText(), styleText(), history(contact.id)]);

  const result: AgentResult = await runAgent({
    purpose: "sales_bot",
    system: [
      `Ты консультант онлайн-школы «${APP_NAME}» в Telegram. Помогаешь выбрать курс и купить его.`,
      "Отвечай только по фактам ниже. Чего в них нет — того ты не знаешь: не выдумывай цены, даты, скидки и обещания. Если ответа нет — вызови call_expert.",
      "Отвечай коротко: 1–4 предложения, без markdown и списков со звёздочками. Обращайся на «вы».",
      "Если человек не знает, какой курс выбрать, задай по одному 2–3 вопроса: какая цель, какой уровень сейчас, сколько времени в неделю готов учиться. Потом предложи один курс из списка и объясни почему.",
      "Когда человек выбрал курс и хочет купить — вызови send_payment_link и скажи, что оплатить можно на странице курса, зарегистрировавшись на сайте с той же почтой.",
      hasPhone ? "Телефон человека уже есть." : "Когда человек заинтересовался — вызови ask_phone, чтобы он мог оставить телефон одной кнопкой.",
      "Если человек написал почту — вызови save_email. Никогда не проси данные карты и пароли.",
      `Стиль школы: ${style}`,
      "",
      facts,
    ].join("\n"),
    messages: messages.length ? messages : [{ role: "user", text: maskContacts(text) }],
    tools,
    maxTokens: 600,
    demo: () => demoAnswer(contact, text, reply),
  });
  if (!result.ok) return null;
  reply.text = result.text.trim() || (reply.handoff ? "Позвал эксперта — он ответит здесь, в этом чате." : "");
  return reply;
}

// ─── Учебный ИИ: простые правила вместо нейросети ───────────────────────

async function demoAnswer(contact: Contact, text: string, reply: SalesReply): Promise<AgentResult> {
  const usage = { input: 0, output: 0 };
  const done = (answer: string): AgentResult => ({ ok: true, text: answer, toolCalls: [], usage });
  const intent = detectSalesIntent(text);
  const courses = await publishedCourses();
  const course = matchCourse(text, courses);

  const email = findEmail(text);
  if (email && (await saveContactEmail(contact, email))) {
    return done("Спасибо, почту записал. Регистрируйтесь на сайте с ней — так мы сразу увидим вашу оплату.");
  }

  if (intent === "expert") {
    reply.handoff = { reason: text.slice(0, 300) };
    return done("Позвал эксперта — он ответит здесь, в этом чате.");
  }

  if (intent === "buy" && course) {
    reply.payment = (await givePaymentLink(contact, course.id)) ?? undefined;
    if (!contact.phone) reply.askPhone = true;
    return done(
      `Отлично! Курс «${course.title}» — ${formatMoney(course.price.toNumber())}. Оплатить можно на странице курса: зарегистрируйтесь на сайте и нажмите «Купить». Кнопка ниже.`,
    );
  }

  // Вопрос не про цену и не про конкретный курс — ищем ответ в базе знаний
  if (intent === "other" && !course) {
    const entries = await db.knowledgeEntry.findMany({ where: { kind: { not: "style" } }, select: { title: true, content: true } });
    const entry = bestKnowledge(text, entries);
    if (entry) return done(entry.content);
  }

  if (intent === "buy" || intent === "price" || course) {
    if (course) {
      return done(`«${course.title}» — ${formatMoney(course.price.toNumber())}. ${course.description.slice(0, 300)}\n\nХотите на этот курс? Напишите «беру».`);
    }
    if (!contact.phone) reply.askPhone = true;
    const list = courses.slice(0, 8).map((c) => `• ${c.title} — ${formatMoney(c.price.toNumber())}`).join("\n");
    return done(`Вот наши курсы:\n${list}\n\nНапишите, какой интересен, — расскажу подробнее.`);
  }

  return done("Точного ответа у меня нет. Нажмите «Позвать эксперта» — он ответит здесь же. Или спросите о курсах и ценах.");
}
