import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { EmptyState, Pagination } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { requirePermission } from "@/lib/session";
import { QUESTION_KINDS, QUESTION_STATUS_LABELS, type QuestionKind } from "@/lib/support-text";
import { buildHref, getParam, getTableParams } from "@/lib/table-params";
import { supportBotToken } from "@/lib/telegram";
import { cn } from "@/lib/utils";
import { AnswerForm } from "./answer-form";

// Вопросы учеников (модуль автоматизации, урок 5): то, на что бот поддержки не ответил сам,
// а также возвраты и жалобы — их бот всегда передаёт людям.

export const metadata: Metadata = { title: "Вопросы учеников" };

/** Сколько ученик ждал ответа: «25 мин», «3 ч», «2 дн». */
function waited(from: Date, to: Date): string {
  const minutes = Math.max(1, Math.round((to.getTime() - from.getTime()) / 60_000));
  if (minutes < 60) return `${minutes} мин`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} ч` : `${Math.round(hours / 24)} дн`;
}

const TABS = [
  { value: "open", label: "Ждут ответа" },
  { value: "answered", label: "Отвечены" },
] as const;

export default async function QuestionsPage({ searchParams }: PageProps<"/questions">) {
  await requirePermission("questions.view");
  const params = await searchParams;
  const { page, skip, take } = getTableParams(params, ["createdAt"] as const, "createdAt");
  const status = getParam(params, "status") === "answered" ? "answered" : "open";

  const where = { status };
  const [questions, total, openCount] = await Promise.all([
    db.supportQuestion.findMany({
      where,
      orderBy: { createdAt: status === "open" ? "asc" : "desc" },
      skip,
      take,
      include: { user: { select: { name: true, email: true } }, answeredBy: { select: { name: true } } },
    }),
    db.supportQuestion.count({ where }),
    db.supportQuestion.count({ where: { status: "open" } }),
  ]);

  return (
    <>
      <PageHeader
        title="Вопросы учеников"
        description={
          supportBotToken()
            ? "На что бот поддержки не ответил сам, а также возвраты и жалобы. Ответ придёт ученику в Telegram и в личный кабинет."
            : "Вопросы, которые ученики задали в личном кабинете. Бот поддержки ещё не подключён: TG_SUPPORT_BOT_TOKEN в .env."
        }
      />
      <div className="flex gap-2">
        {TABS.map((tab) => (
          <Link
            key={tab.value}
            href={buildHref("/questions", params, { status: tab.value === "open" ? null : tab.value, page: null })}
            className={cn("rounded-md border px-3 py-1.5 text-sm", status === tab.value ? "bg-muted font-medium" : "text-muted-foreground")}
          >
            {tab.label}
            {tab.value === "open" && openCount > 0 ? ` (${openCount})` : ""}
          </Link>
        ))}
      </div>

      {questions.length === 0 ? (
        <EmptyState title={status === "open" ? "Все вопросы отвечены" : "Отвеченных вопросов пока нет"} />
      ) : (
        <div className="grid gap-4">
          {questions.map((q) => (
            <Card key={q.id} data-testid="question">
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                  {q.user.name}
                  <Badge variant={q.kind === "question" ? "outline" : "destructive"}>{QUESTION_KINDS[q.kind as QuestionKind] ?? q.kind}</Badge>
                  <Badge variant="secondary">{QUESTION_STATUS_LABELS[q.status] ?? q.status}</Badge>
                </CardTitle>
                <CardDescription>
                  {q.user.email} · {formatDateTime(q.createdAt)}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4">
                <p className="whitespace-pre-line">{q.text}</p>
                {q.answer ? (
                  <div className="rounded-md bg-muted px-3 py-2 text-sm">
                    <div className="mb-1 text-xs text-muted-foreground">
                      Ответ · {q.answeredBy?.name ?? "—"} · {q.answeredAt ? `${formatDateTime(q.answeredAt)} · ждали ${waited(q.createdAt, q.answeredAt)}` : ""}
                    </div>
                    <p className="whitespace-pre-line">{q.answer}</p>
                  </div>
                ) : (
                  <AnswerForm id={q.id} />
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <Pagination pathname="/questions" params={params} page={page} total={total} />
    </>
  );
}
