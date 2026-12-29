import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { EmptyState, Pagination } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { mailMode } from "@/lib/mail";
import { MAILING_STATUS_LABELS } from "@/lib/mailing-text";
import { requirePermission } from "@/lib/session";
import { getTableParams } from "@/lib/table-params";

// Раздел «Рассылки» (модуль автоматизации, урок 2): история рассылок из бота школы. Только для эксперта.

export const metadata: Metadata = { title: "Рассылки" };

const SORT_COLUMNS = ["createdAt"] as const;

const MODE_TEXT = {
  smtp: "Почта подключена — письма уходят настоящим людям.",
  demo: "Почта ещё не подключена — работает учебная почта: рассылка проходит, но настоящим людям письма не уходят.",
  off: "Почта не подключена — рассылки не отправляются. Заполните настройки почты (SMTP_…) в .env.",
};

export default async function MailingsPage({ searchParams }: PageProps<"/mailings">) {
  await requirePermission("mailings.manage");
  const params = await searchParams;
  const { page, skip, take } = getTableParams(params, SORT_COLUMNS, "createdAt");

  const [mailings, total] = await Promise.all([
    db.mailing.findMany({
      where: { status: { not: "draft" } },
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: { author: { select: { name: true } } },
    }),
    db.mailing.count({ where: { status: { not: "draft" } } }),
  ]);

  return (
    <>
      <PageHeader title="Рассылки" description="Рассылки делаются в боте школы в Telegram: кнопка «Новая рассылка»." />
      <p className="text-sm text-muted-foreground">{MODE_TEXT[mailMode()]}</p>

      {mailings.length === 0 ? (
        <EmptyState title="Рассылок пока нет" description="Откройте бот школы в Telegram и нажмите «Новая рассылка»" />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Тема</TableHead>
                  <TableHead>Кому</TableHead>
                  <TableHead>Доставлено</TableHead>
                  <TableHead>Статус</TableHead>
                  <TableHead>Кто отправил</TableHead>
                  <TableHead className="pr-4">Когда</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {mailings.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="pl-4">
                      <div className="font-medium">{m.subject}</div>
                      <div className="line-clamp-1 max-w-md text-sm text-muted-foreground">{m.body}</div>
                    </TableCell>
                    <TableCell>{m.groupLabel}</TableCell>
                    <TableCell>
                      {m.sent} из {m.total}
                      {m.failed > 0 && <span className="text-destructive"> · не дошло {m.failed}</span>}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={m.status === "done" ? "default" : "outline"}>{MAILING_STATUS_LABELS[m.status] ?? m.status}</Badge>
                        {m.demo && <Badge variant="secondary">Учебная почта</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{m.author?.name ?? "—"}</TableCell>
                    <TableCell className="pr-4 text-muted-foreground">{formatDateTime(m.sentAt ?? m.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      <Pagination pathname="/mailings" params={params} page={page} total={total} />
    </>
  );
}
