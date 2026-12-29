import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { formatDateTime, formatMoney } from "@/lib/format";
import { latestOffers } from "@/lib/market";
import type { Topic } from "@/lib/market-text";
import { requirePermission } from "@/lib/session";
import { AddCompetitorForm, CollectButton, DeleteCompetitorButton } from "./competitor-forms";

// Конкуренты и аудитория (модуль автоматизации, урок 7).
// Таблица сравнения (у каждой строки — ссылка на источник и дата), темы вопросов аудитории, выводы и идеи.

export const metadata: Metadata = { title: "Конкуренты" };

const STATUS_LABELS: Record<string, string> = { ok: "собрано", blocked: "сайт запрещает роботам", error: "не открылась" };

export default async function CompetitorsPage() {
  await requirePermission("competitors.manage");
  const [competitors, report, ourCourses] = await Promise.all([
    latestOffers(),
    db.marketReport.findFirst({ orderBy: { createdAt: "desc" } }),
    db.course.findMany({ where: { published: true }, orderBy: { title: "asc" }, select: { id: true, title: true, price: true } }),
  ]);
  const rows = competitors.flatMap((c) => c.offers.map((o, i) => ({ key: `${c.id}-${i}`, competitor: c, offer: o })));
  const topics = (report?.topics ?? []) as Topic[];

  return (
    <>
      <PageHeader
        title="Конкуренты"
        description="Сервис сам открывает страницы конкурентов, ИИ собирает курсы и цены в таблицу. По понедельникам короткий отчёт приходит в бот школы."
        actions={competitors.length > 0 ? <CollectButton /> : undefined}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Кого сравниваем</CardTitle>
              <CardDescription>3–5 школ, открытые страницы с курсами и ценами</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              {competitors.map((c) => (
                <div key={c.id} className="flex items-start justify-between gap-2 text-sm" data-testid="competitor">
                  <div className="grid gap-0.5">
                    <a href={c.url} target="_blank" rel="noreferrer nofollow" className="font-medium underline underline-offset-4">
                      {c.name}
                    </a>
                    <span className="text-xs text-muted-foreground">
                      {c.lastTry
                        ? `${formatDateTime(c.lastTry.fetchedAt)} · ${STATUS_LABELS[c.lastTry.status] ?? c.lastTry.status}${c.lastTry.error ? `: ${c.lastTry.error}` : ""}`
                        : "ещё не собирали"}
                    </span>
                  </div>
                  <DeleteCompetitorButton id={c.id} name={c.name} />
                </div>
              ))}
              <AddCompetitorForm />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Ваши курсы</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1 text-sm">
              {ourCourses.map((c) => (
                <div key={c.id} className="flex justify-between gap-2">
                  <span>{c.title}</span>
                  <span className="text-muted-foreground">{formatMoney(c.price.toNumber())}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="grid content-start gap-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Сравнение</CardTitle>
              <CardDescription>Пустая клетка — на странице этого нет. Цены, которой нет на странице, в таблице не будет</CardDescription>
            </CardHeader>
            <CardContent>
              {rows.length === 0 ? (
                <EmptyState title="Таблица пока пустая" description="Добавьте конкурентов и нажмите «Собрать сейчас»." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Школа и курс</TableHead>
                      <TableHead>Цена</TableHead>
                      <TableHead>Формат</TableHead>
                      <TableHead>Длительность</TableHead>
                      <TableHead>Что входит</TableHead>
                      <TableHead>Куратор</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map(({ key, competitor, offer }) => (
                      <TableRow key={key} data-testid="offer-row">
                        <TableCell className="whitespace-normal">
                          <div className="font-medium">{offer.course}</div>
                          <a href={competitor.url} target="_blank" rel="noreferrer nofollow" className="text-xs text-muted-foreground underline">
                            {competitor.name}
                            {competitor.fetchedAt ? `, ${formatDateTime(competitor.fetchedAt)}` : ""}
                          </a>
                        </TableCell>
                        <TableCell>
                          {offer.price !== null ? formatMoney(offer.price) : ""}
                          {offer.previousPrice !== null && offer.price !== null && offer.previousPrice !== offer.price && (
                            <div className="text-xs text-muted-foreground">было {formatMoney(offer.previousPrice)}</div>
                          )}
                        </TableCell>
                        <TableCell>{offer.format}</TableCell>
                        <TableCell>{offer.duration}</TableCell>
                        <TableCell className="whitespace-normal">{offer.includes}</TableCell>
                        <TableCell>{offer.feedback}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {report && (
            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>О чём спрашивает аудитория</CardTitle>
                  <CardDescription>Вопросы в ботах и заявках за 30 дней</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-2 text-sm">
                  {topics.length === 0 ? (
                    <span className="text-muted-foreground">Вопросов пока мало</span>
                  ) : (
                    topics.map((t) => (
                      <div key={t.topic} className="flex justify-between gap-2">
                        <span>{t.topic}</span>
                        <Badge variant="secondary">{t.count}</Badge>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Выводы и идеи</CardTitle>
                  <CardDescription>Отчёт от {formatDateTime(report.createdAt)}</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 text-sm" data-testid="market-report">
                  <ul className="grid list-disc gap-1 pl-4">
                    {report.conclusions.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                  <p className="font-medium">Идеи для продукта и рекламы</p>
                  <ul className="grid list-disc gap-1 pl-4">
                    {report.ideas.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
