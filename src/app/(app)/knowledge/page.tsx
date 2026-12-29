import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { aiModeLabel } from "@/lib/ai";
import { KNOWLEDGE_KINDS, type KnowledgeKind } from "@/lib/knowledge";
import { requirePermission } from "@/lib/session";
import { KnowledgeForm, KnowledgeItem } from "./knowledge-forms";

// База знаний для ИИ (модуль автоматизации, урок 3): что нейросеть знает о школе.

export const metadata: Metadata = { title: "База знаний" };

export default async function KnowledgePage() {
  await requirePermission("knowledge.manage");
  const [entries, courses] = await Promise.all([
    db.knowledgeEntry.findMany({ orderBy: [{ kind: "asc" }, { createdAt: "asc" }] }),
    db.course.findMany({ where: { published: true }, orderBy: { title: "asc" }, select: { id: true, title: true, price: true } }),
  ]);
  const kinds = KNOWLEDGE_KINDS as Record<string, string>;

  return (
    <>
      <PageHeader
        title="База знаний"
        description={`Всё, что ИИ знает о школе. Он отвечает только по этим фактам и ничего не выдумывает. Сейчас работает: ${aiModeLabel()}.`}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="grid content-start gap-6 lg:col-span-2">
          {(Object.keys(KNOWLEDGE_KINDS) as KnowledgeKind[]).map((kind) => {
            const items = entries.filter((e) => e.kind === kind);
            return (
              <Card key={kind}>
                <CardHeader>
                  <CardTitle>{KNOWLEDGE_KINDS[kind]}</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-4">
                  {items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Пока пусто</p>
                  ) : (
                    items.map((e) => <KnowledgeItem key={e.id} entry={e} kinds={kinds} />)
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Добавить</CardTitle>
              <CardDescription>Частый вопрос, правило или то, как вы общаетесь с клиентами</CardDescription>
            </CardHeader>
            <CardContent>
              <KnowledgeForm kinds={kinds} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Курсы</CardTitle>
              <CardDescription>Берутся из каталога сами — переписывать не нужно</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              {courses.length === 0 ? (
                <p className="text-muted-foreground">Опубликованных курсов нет</p>
              ) : (
                courses.map((c) => (
                  <div key={c.id} className="flex justify-between gap-3">
                    <span>{c.title}</span>
                    <span className="text-muted-foreground">{formatMoney(c.price.toNumber())}</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
