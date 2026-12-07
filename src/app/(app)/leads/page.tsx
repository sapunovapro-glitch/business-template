import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import type { Prisma } from "@/generated/prisma/client";
import { PageHeader } from "@/components/page-header";
import { EmptyState, Pagination, SortableHead, TableToolbar } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { leadScope } from "@/lib/lead-access";
import { formatPhone, LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS, leadSourceLabel, leadStatusLabel } from "@/lib/leads";
import { can } from "@/lib/roles";
import { requirePermission } from "@/lib/session";
import { buildHref, getParam, getTableParams } from "@/lib/table-params";
import { CreateLeadDialog, ImportLeadsDialog } from "./lead-forms";

// «Заявки» (урок 7): учёт вместо Excel. Куратор видит только свои заявки, эксперт — все.

export const metadata: Metadata = { title: "Заявки" };

const SORT_COLUMNS = ["createdAt", "name"] as const;

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const user = await requirePermission("leads.view");
  const seeAll = can(user.role, "leads.view_all");
  const params = await searchParams;
  const { q, sort, dir, page, skip, take } = getTableParams(params, SORT_COLUMNS, "createdAt");
  const status = getParam(params, "status");
  const source = getParam(params, "source");
  const assignee = getParam(params, "assignee");
  const digits = q?.replace(/\D/g, "");

  const where: Prisma.LeadWhereInput = {
    ...leadScope(user),
    ...(q && {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        ...(digits && digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
      ],
    }),
    ...(status && status in LEAD_STATUS_LABELS && { status }),
    ...(source && source in LEAD_SOURCE_LABELS && { source }),
    ...(seeAll && assignee === "none" && { assigneeId: null }),
    ...(seeAll && assignee && assignee !== "none" && { assigneeId: assignee }),
  };

  const [leads, total, courses, staff] = await Promise.all([
    db.lead.findMany({
      where,
      orderBy: { [sort]: dir },
      skip,
      take,
      include: { assignee: { select: { name: true } }, course: { select: { title: true } } },
    }),
    db.lead.count({ where }),
    db.course.findMany({ orderBy: { title: "asc" }, select: { id: true, title: true } }),
    seeAll ? db.user.findMany({ where: { role: { in: ["admin", "manager"] }, banned: false }, select: { id: true, name: true } }) : [],
  ]);

  const pathname = "/leads";
  const exportHref = buildHref("/leads/export", params, { page: null });

  return (
    <>
      <PageHeader
        title="Заявки"
        description={seeAll ? "Все заявки на обучение" : "Заявки, за которые вы отвечаете"}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" render={<a href={exportHref} />}>
              <Download />
              Выгрузить в Excel
            </Button>
            {can(user.role, "leads.import") && <ImportLeadsDialog />}
            <CreateLeadDialog courses={courses} />
          </div>
        }
      />
      <TableToolbar pathname={pathname} q={q} placeholder="Имя, телефон или почта">
        <NativeSelect name="status" defaultValue={status ?? ""} className="sm:w-40" aria-label="Статус">
          <option value="">Все статусы</option>
          {Object.entries(LEAD_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="source" defaultValue={source ?? ""} className="sm:w-36" aria-label="Источник">
          <option value="">Все источники</option>
          {Object.entries(LEAD_SOURCE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
        {seeAll && (
          <NativeSelect name="assignee" defaultValue={assignee ?? ""} className="sm:w-44" aria-label="Ответственный">
            <option value="">Все кураторы</option>
            <option value="none">Без ответственного</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </NativeSelect>
        )}
      </TableToolbar>

      {leads.length === 0 ? (
        <EmptyState title="Заявок нет" description="Новые заявки с сайта появятся здесь" />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableHead pathname={pathname} params={params} column="name" current={sort} dir={dir} className="pl-4">
                    Клиент
                  </SortableHead>
                  <TableHead>Статус</TableHead>
                  <TableHead>Источник</TableHead>
                  <TableHead>Курс</TableHead>
                  <TableHead>Ответственный</TableHead>
                  <SortableHead pathname={pathname} params={params} column="createdAt" current={sort} dir={dir}>
                    Пришла
                  </SortableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leads.map((lead) => (
                  <TableRow key={lead.id}>
                    <TableCell className="pl-4">
                      <Link href={`/leads/${lead.id}`} className="font-medium hover:underline">
                        {lead.name}
                      </Link>
                      <div className="text-sm text-muted-foreground">{formatPhone(lead.phone)}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={lead.status === "new" ? "default" : lead.status === "rejected" ? "secondary" : "outline"}>
                        {leadStatusLabel(lead.status)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{leadSourceLabel(lead.source)}</TableCell>
                    <TableCell>{lead.course?.title ?? "—"}</TableCell>
                    <TableCell>{lead.assignee?.name ?? <span className="text-muted-foreground">Не назначен</span>}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDateTime(lead.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      <Pagination pathname={pathname} params={params} page={page} total={total} />
    </>
  );
}
