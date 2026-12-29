import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Prisma } from "@/generated/prisma/client";
import { PageHeader } from "@/components/page-header";
import { EmptyState, Pagination, TableToolbar } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { formatPhone, leadStatusLabel } from "@/lib/leads";
import { can } from "@/lib/roles";
import { requirePermission } from "@/lib/session";
import { getParam, getTableParams } from "@/lib/table-params";
import { salesBotToken } from "@/lib/telegram";
import { cn } from "@/lib/utils";
import { ModeButton, RemindButton } from "./mode-button";

// Диалоги бота продаж (модуль автоматизации, урок 4).
// Эксперт видит все переписки, куратор — только клиентов своих заявок.
// Отвечают клиенту из бота школы (кнопка «Ответить клиенту») — здесь только читаем.

export const metadata: Metadata = { title: "Диалоги" };

const ROLE_LABELS: Record<string, string> = { client: "Клиент", bot: "Бот", expert: "Эксперт" };

export default async function ChatsPage({ searchParams }: PageProps<"/chats">) {
  const user = await requirePermission("chats.view");
  const params = await searchParams;
  const { q, page, skip, take } = getTableParams(params, ["lastMessageAt"] as const, "lastMessageAt");
  const selectedId = getParam(params, "id");

  const scope: Prisma.BotContactWhereInput = {
    bot: "sales",
    ...(can(user.role, "leads.view_all") ? {} : { lead: { assigneeId: user.id } }),
  };
  const where: Prisma.BotContactWhereInput = {
    ...scope,
    ...(q && { OR: [{ name: { contains: q, mode: "insensitive" } }, { username: { contains: q, mode: "insensitive" } }] }),
  };

  const [contacts, total, selected] = await Promise.all([
    db.botContact.findMany({
      where,
      orderBy: { lastMessageAt: "desc" },
      skip,
      take,
      select: { id: true, name: true, username: true, mode: true, lastMessageAt: true, phone: true },
    }),
    db.botContact.count({ where }),
    selectedId
      ? db.botContact.findFirst({
          where: { id: selectedId, ...scope },
          include: {
            messages: { orderBy: { createdAt: "asc" }, take: 200 },
            lead: { select: { id: true, status: true } },
          },
        })
      : null,
  ]);
  // Чужая или удалённая переписка — «не найдено»
  if (selectedId && !selected) notFound();

  return (
    <>
      <PageHeader
        title="Диалоги"
        actions={can(user.role, "leads.view_all") ? <RemindButton /> : undefined}
        description={
          salesBotToken()
            ? "Переписка бота продаж с клиентами. Ответить клиенту — кнопка «Ответить клиенту» в боте школы."
            : "Бот продаж ещё не подключён: добавьте TG_SALES_BOT_TOKEN в .env."
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="grid content-start gap-4">
          <TableToolbar pathname="/chats" q={q} placeholder="Имя или @ник" />
          {contacts.length === 0 ? (
            <EmptyState title="Переписок пока нет" description="Они появятся, когда клиенты напишут боту продаж." />
          ) : (
            <Card className="py-2">
              <CardContent className="grid gap-1 px-2">
                {contacts.map((c) => (
                  <Link
                    key={c.id}
                    href={`/chats?id=${c.id}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
                    className={cn("grid gap-0.5 rounded-md px-3 py-2 hover:bg-muted", c.id === selected?.id && "bg-muted")}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{c.name || "Без имени"}</span>
                      {c.mode === "expert" && <Badge variant="secondary">Эксперт</Badge>}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(c.lastMessageAt)}
                      {c.phone ? ` · ${formatPhone(c.phone)}` : ""}
                    </span>
                  </Link>
                ))}
              </CardContent>
            </Card>
          )}
          <Pagination pathname="/chats" params={params} page={page} total={total} />
        </div>

        {selected ? (
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
              <div className="grid gap-1">
                <CardTitle>{selected.name || "Без имени"}</CardTitle>
                <CardDescription>
                  {[
                    selected.username && `@${selected.username}`,
                    selected.phone && formatPhone(selected.phone),
                    selected.email,
                    selected.mailingConsentAt ? "подписан на новости" : "без рассылки",
                    selected.blocked && "остановил бота",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </CardDescription>
                {selected.lead && (
                  <Link href={`/leads/${selected.lead.id}`} className="text-sm underline underline-offset-4">
                    Заявка: {leadStatusLabel(selected.lead.status)}
                  </Link>
                )}
              </div>
              <ModeButton id={selected.id} mode={selected.mode} />
            </CardHeader>
            <CardContent className="grid gap-3">
              {selected.messages.map((m) => (
                <div
                  key={m.id}
                  className={cn(
                    "max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-line",
                    m.role === "client" ? "justify-self-start bg-muted" : "justify-self-end bg-primary/10",
                  )}
                >
                  <div className="mb-1 text-xs text-muted-foreground">
                    {ROLE_LABELS[m.role] ?? m.role} · {formatDateTime(m.createdAt)}
                  </div>
                  {m.text}
                </div>
              ))}
            </CardContent>
          </Card>
        ) : (
          <EmptyState title="Выберите переписку" description="Слева — все, кто писал боту продаж." />
        )}
      </div>
    </>
  );
}
