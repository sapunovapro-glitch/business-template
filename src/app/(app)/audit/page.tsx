import type { Metadata } from "next";
import type { Prisma } from "@/generated/prisma/client";
import { PageHeader } from "@/components/page-header";
import { EmptyState, Pagination, TableToolbar } from "@/components/data-table";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AUDIT_ACTION_LABELS, auditActionLabel } from "@/lib/audit";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { requirePermission } from "@/lib/session";
import { getParam, getTableParams } from "@/lib/table-params";

export const metadata: Metadata = { title: "Журнал действий" };

export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  await requirePermission("audit.view");
  const params = await searchParams;
  const { q, page, skip, take } = getTableParams(params, ["createdAt"] as const, "createdAt");
  const actionFilter = getParam(params, "action");

  const where: Prisma.AuditLogWhereInput = {
    ...(actionFilter && actionFilter in AUDIT_ACTION_LABELS && { action: actionFilter }),
    ...(q && {
      user: {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
        ],
      },
    }),
  };

  const [logs, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: { user: { select: { name: true, email: true } } },
    }),
    db.auditLog.count({ where }),
  ]);

  const pathname = "/audit";

  return (
    <>
      <PageHeader title="Журнал действий" description="Кто, что и когда делал в сервисе" />
      <TableToolbar pathname={pathname} q={q} placeholder="Имя или почта пользователя">
        <NativeSelect name="action" defaultValue={actionFilter ?? ""} className="sm:w-56" aria-label="Действие">
          <option value="">Все действия</option>
          {Object.entries(AUDIT_ACTION_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </TableToolbar>

      {logs.length === 0 ? (
        <EmptyState title="Записей нет" />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Когда</TableHead>
                  <TableHead>Кто</TableHead>
                  <TableHead>Действие</TableHead>
                  <TableHead>Подробности</TableHead>
                  <TableHead className="pr-4">IP-адрес</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="pl-4 whitespace-nowrap text-muted-foreground">
                      {formatDateTime(log.createdAt)}
                    </TableCell>
                    <TableCell>{log.user ? log.user.name : <span className="text-muted-foreground">Система</span>}</TableCell>
                    <TableCell>{auditActionLabel(log.action)}</TableCell>
                    <TableCell className="max-w-xs truncate font-mono text-xs text-muted-foreground">
                      {log.details ? JSON.stringify(log.details) : "—"}
                    </TableCell>
                    <TableCell className="pr-4 text-muted-foreground">{log.ipAddress ?? "—"}</TableCell>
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
