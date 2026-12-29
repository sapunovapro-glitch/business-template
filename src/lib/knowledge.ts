import "server-only";
import { db } from "@/lib/db";
import { courseFormatLabel } from "@/lib/catalog";
import { formatMoney } from "@/lib/format";

// База знаний для ИИ (модуль автоматизации, урок 3): всё, что нейросеть должна знать о школе.
// Курсы и цены берутся из каталога — их не нужно переписывать руками, они всегда актуальные.
// Остальное (как общаемся, частые вопросы, правила) эксперт пишет в разделе «База знаний».
// Нейросеть отвечает только по этим фактам: чего здесь нет — того она не знает.

export const KNOWLEDGE_KINDS = {
  style: "Как мы общаемся",
  faq: "Частый вопрос",
  rules: "Правила",
  other: "Другое",
} as const;

export type KnowledgeKind = keyof typeof KNOWLEDGE_KINDS;

export function isKnowledgeKind(value: unknown): value is KnowledgeKind {
  return typeof value === "string" && value in KNOWLEDGE_KINDS;
}

export async function coursesText(): Promise<string> {
  const courses = await db.course.findMany({
    where: { published: true },
    orderBy: { title: "asc" },
    select: { id: true, title: true, description: true, price: true, durationWeeks: true, format: true },
  });
  if (courses.length === 0) return "Курсов в каталоге пока нет.";
  return courses
    .map(
      (c) =>
        `- ${c.title} (id ${c.id}): ${formatMoney(c.price.toNumber())}, ${courseFormatLabel(c.format)}` +
        `${c.durationWeeks ? `, ${c.durationWeeks} нед.` : ""}${c.description ? `. ${c.description.slice(0, 300)}` : ""}`,
    )
    .join("\n");
}

export async function knowledgeText(): Promise<string> {
  const [courses, entries] = await Promise.all([
    coursesText(),
    db.knowledgeEntry.findMany({ orderBy: [{ kind: "asc" }, { createdAt: "asc" }] }),
  ]);
  const sections = (Object.keys(KNOWLEDGE_KINDS) as KnowledgeKind[])
    .map((kind) => {
      const items = entries.filter((e) => e.kind === kind);
      if (items.length === 0) return "";
      return `${KNOWLEDGE_KINDS[kind]}:\n${items.map((e) => `- ${e.title}: ${e.content}`).join("\n")}`;
    })
    .filter(Boolean);
  return [`Курсы школы:\n${courses}`, ...sections].join("\n\n");
}

/** Как общаемся с клиентами — отдельно, чтобы подставить в каждую задачу. */
export async function styleText(): Promise<string> {
  const style = await db.knowledgeEntry.findMany({ where: { kind: "style" }, select: { content: true } });
  return style.map((s) => s.content).join("\n") || "Пишем на «вы», тепло, коротко и по делу, без канцелярита.";
}
