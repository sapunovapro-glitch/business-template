import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { auditActionLabel } from "@/lib/audit";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { leadScope } from "@/lib/lead-access";
import { formatPhone, leadSourceLabel } from "@/lib/leads";
import { can } from "@/lib/roles";
import { requirePermission } from "@/lib/session";
import { AssignSelect, CommentForm, LeadStatusSelect } from "../lead-forms";

// Карточка заявки (урок 7): статус, ответственный, комментарии и история изменений.

export const metadata: Metadata = { title: "Заявка" };

function describe(details: unknown): string {
  if (!details || typeof details !== "object") return "";
  const d = details as Record<string, unknown>;
  if (d.from !== undefined && d.to !== undefined) return `${d.from} → ${d.to}`;
  if (d.to !== undefined) return String(d.to);
  return "";
}

export default async function LeadPage({ params }: PageProps<"/leads/[leadId]">) {
  const user = await requirePermission("leads.view");
  const { leadId } = await params;
  // Куратору чужая заявка — «не найдено»
  const lead = await db.lead.findFirst({
    where: { id: leadId, ...leadScope(user) },
    include: {
      course: { select: { title: true } },
      comments: { orderBy: { createdAt: "desc" }, include: { author: { select: { name: true } } } },
    },
  });
  if (!lead) notFound();

  const seeAll = can(user.role, "leads.view_all");
  const [history, staff] = await Promise.all([
    db.auditLog.findMany({
      where: { entity: "lead", entityId: lead.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { user: { select: { name: true } } },
    }),
    seeAll ? db.user.findMany({ where: { role: { in: ["admin", "manager"] }, banned: false }, select: { id: true, name: true } }) : [],
  ]);

  return (
    <>
      <Button variant="ghost" size="sm" className="self-start" render={<Link href="/leads" />}>
        <ArrowLeft />
        Все заявки
      </Button>
      <PageHeader title={lead.name} description={`${formatPhone(lead.phone)}${lead.email ? ` · ${lead.email}` : ""}`} />

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="grid content-start gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Заявка</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className="w-28 text-muted-foreground">Статус</span>
                <LeadStatusSelect leadId={lead.id} status={lead.status} />
              </div>
              {seeAll && (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="w-28 text-muted-foreground">Ответственный</span>
                  <AssignSelect leadId={lead.id} assigneeId={lead.assigneeId} staff={staff} />
                </div>
              )}
              <div className="flex gap-3">
                <span className="w-28 text-muted-foreground">Откуда</span>
                {leadSourceLabel(lead.source)}
              </div>
              <div className="flex gap-3">
                <span className="w-28 text-muted-foreground">Курс</span>
                {lead.course?.title ?? "—"}
              </div>
              <div className="flex gap-3">
                <span className="w-28 text-muted-foreground">Пришла</span>
                {formatDateTime(lead.createdAt)}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Комментарии</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <CommentForm leadId={lead.id} />
              {lead.comments.map((c) => (
                <div key={c.id} className="grid gap-1 border-t pt-3 text-sm">
                  <div className="text-muted-foreground">
                    {c.author?.name ?? "Клиент"}, {formatDateTime(c.createdAt)}
                  </div>
                  <p className="whitespace-pre-line">{c.text}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <Card className="self-start">
          <CardHeader>
            <CardTitle>История</CardTitle>
          </CardHeader>
          <CardContent>
            {history.length === 0 && <p className="text-sm text-muted-foreground">Изменений пока не было.</p>}
            <ol className="grid gap-3 text-sm" data-testid="lead-history">
              {history.map((h) => (
                <li key={h.id} className="grid gap-0.5">
                  <span>
                    {auditActionLabel(h.action)} {describe(h.details) && <b>{describe(h.details)}</b>}
                  </span>
                  <span className="text-muted-foreground">
                    {h.user?.name ?? "Сайт"}, {formatDateTime(h.createdAt)}
                  </span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
