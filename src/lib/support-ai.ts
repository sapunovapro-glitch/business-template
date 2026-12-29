import "server-only";
import { db } from "@/lib/db";
import { runAgent, type AgentResult, type AiTool } from "@/lib/ai";
import { maskContacts } from "@/lib/ai/mask";
import { APP_NAME } from "@/lib/config";
import { knowledgeText, styleText } from "@/lib/knowledge";
import { bestKnowledge } from "@/lib/sales-text";
import { createQuestion, myBookingsText, myCoursesText, myPaymentsText } from "@/lib/support";
import { detectSupportIntent, isQuestionKind, type QuestionKind } from "@/lib/support-text";

// ИИ-помощник в боте поддержки (модуль автоматизации, урок 5).
// Отвечает ученику 24/7: про его курсы, записи и оплаты — только его собственные
// (id ученика берётся из подключённого бота, нейросеть его не выбирает),
// и на частые вопросы — по базе знаний. Возвраты и жалобы всегда передаёт куратору.

export type SupportReply = { text: string; questionId?: string };

export async function answerStudent(contact: { id: string; userId: string }, text: string): Promise<SupportReply | null> {
  const userId = contact.userId;
  const reply: SupportReply = { text: "" };

  const tools: AiTool[] = [
    {
      name: "my_courses",
      description: "Курсы этого ученика: сколько уроков пройдено и какой следующий",
      inputSchema: { type: "object", properties: {} },
      run: () => myCoursesText(userId),
    },
    {
      name: "my_bookings",
      description: "Ближайшие записи этого ученика на консультации",
      inputSchema: { type: "object", properties: {} },
      run: () => myBookingsText(userId),
    },
    {
      name: "my_payments",
      description: "Последние оплаты этого ученика",
      inputSchema: { type: "object", properties: {} },
      run: () => myPaymentsText(userId),
    },
    {
      name: "hand_to_curator",
      description:
        "Передать вопрос куратору-человеку. Обязательно для возврата денег (kind=refund) и жалоб (kind=complaint). Также — если в фактах нет ответа (kind=question).",
      inputSchema: {
        type: "object",
        properties: {
          kind: { type: "string", enum: ["question", "refund", "complaint"] },
          summary: { type: "string", description: "Суть вопроса одной-двумя фразами" },
        },
        required: ["kind", "summary"],
      },
      run: async (input) => {
        const kind: QuestionKind = isQuestionKind(input.kind) ? input.kind : "question";
        // Куратор видит слова ученика целиком, а не пересказ нейросети
        reply.questionId = await createQuestion(userId, text, kind);
        return { ok: true, note: "Вопрос передан куратору. Скажи ученику, что ответ придёт сюда же, и ничего не обещай за куратора." };
      },
      final: true,
    },
  ];

  const [facts, style] = await Promise.all([knowledgeText(), styleText()]);
  const result: AgentResult = await runAgent({
    purpose: "support_bot",
    userId,
    system: [
      `Ты помощник учеников онлайн-школы «${APP_NAME}» в Telegram.`,
      "Про курсы, записи и оплаты ученика узнавай только инструментами my_courses, my_bookings, my_payments.",
      "На общие вопросы отвечай только по фактам ниже. Чего нет — не выдумывай: вызови hand_to_curator.",
      "Возврат денег, жалобы и недовольство — всегда hand_to_curator, сам ничего не решай и не обещай.",
      "Отвечай коротко: 1–4 предложения, без markdown. Обращайся на «вы».",
      `Стиль школы: ${style}`,
      "",
      facts,
    ].join("\n"),
    messages: [{ role: "user", text: maskContacts(text) }],
    tools,
    maxTokens: 500,
    demo: () => demoAnswer(userId, text, reply),
  });
  if (!result.ok) return null;
  reply.text = result.text.trim() || (reply.questionId ? "Передал ваш вопрос куратору — ответ придёт сюда." : "");
  return reply;
}

// ─── Учебный ИИ: простые правила вместо нейросети ───────────────────────

async function demoAnswer(userId: string, text: string, reply: SupportReply): Promise<AgentResult> {
  const done = (answer: string): AgentResult => ({ ok: true, text: answer, toolCalls: [], usage: { input: 0, output: 0 } });
  const intent = detectSupportIntent(text);
  if (intent === "refund" || intent === "complaint") {
    reply.questionId = await createQuestion(userId, text, intent);
    return done(
      intent === "refund"
        ? "Вопросы возврата решает куратор — я передал ему ваше сообщение. Ответ придёт сюда."
        : "Мне очень жаль, что так вышло. Передал ваше сообщение куратору — он разберётся и ответит здесь.",
    );
  }
  if (intent === "courses") return done(await myCoursesText(userId));
  if (intent === "booking") return done(await myBookingsText(userId));
  if (intent === "payments") return done(await myPaymentsText(userId));

  const entries = await db.knowledgeEntry.findMany({ where: { kind: { not: "style" } }, select: { title: true, content: true } });
  const entry = bestKnowledge(text, entries);
  if (entry) return done(entry.content);

  reply.questionId = await createQuestion(userId, text, "question");
  return done("Точного ответа у меня нет — передал вопрос куратору. Ответ придёт сюда.");
}
