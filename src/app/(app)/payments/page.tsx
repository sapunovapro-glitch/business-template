import type { Metadata } from "next";
import type { Prisma } from "@/generated/prisma/client";
import { PageHeader } from "@/components/page-header";
import { EmptyState, Pagination, SortableHead, TableToolbar } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { formatDateTime, formatMoney } from "@/lib/format";
import { getActiveProvider, getProviderByName, ORDER_STATUS_LABELS, orderStatusLabel } from "@/lib/payments";
import { requirePermission } from "@/lib/session";
import { getParam, getTableParams } from "@/lib/table-params";
import { OrderActions } from "./order-actions";

// Раздел «Оплаты» (урок 4): все заказы школы. Только для эксперта.

export const metadata: Metadata = { title: "Оплаты" };

const SORT_COLUMNS = ["createdAt", "amount"] as const;

export default async function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  await requirePermission("payments.view");
  const params = await searchParams;
  const { q, sort, dir, page, skip, take } = getTableParams(params, SORT_COLUMNS, "createdAt");
  const statusFilter = getParam(params, "status");

  const where: Prisma.OrderWhereInput = {
    ...(q && {
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { user: { name: { contains: q, mode: "insensitive" } } },
        { user: { email: { contains: q, mode: "insensitive" } } },
      ],
    }),
    ...(statusFilter && statusFilter in ORDER_STATUS_LABELS && { status: statusFilter }),
  };

  const [orders, total, paidSum] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: { [sort]: dir },
      skip,
      take,
      include: { user: { select: { name: true, email: true } } },
    }),
    db.order.count({ where }),
    db.order.aggregate({ where: { ...where, status: "paid" }, _sum: { amount: true } }),
  ]);

  const pathname = "/payments";
  const provider = getActiveProvider();

  return (
    <>
      <PageHeader
        title="Оплаты"
        description={`Все заказы учеников. Способ оплаты сейчас: ${provider.title}`}
      />
      <TableToolbar pathname={pathname} q={q} placeholder="Ученик, почта или курс">
        <NativeSelect name="status" defaultValue={statusFilter ?? ""} className="sm:w-48" aria-label="Статус">
          <option value="">Все статусы</option>
          {Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </TableToolbar>

      <p className="text-sm text-muted-foreground">
        Оплачено по выбранным условиям: <span className="font-medium text-foreground">{formatMoney(paidSum._sum.amount?.toNumber() ?? 0)}</span>
      </p>

      {orders.length === 0 ? (
        <EmptyState title="Оплат пока нет" description="Здесь появятся заказы учеников" />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Ученик</TableHead>
                  <TableHead>Курс</TableHead>
                  <SortableHead pathname={pathname} params={params} column="amount" current={sort} dir={dir}>
                    Сумма
                  </SortableHead>
                  <TableHead>Статус</TableHead>
                  <TableHead>Способ</TableHead>
                  <SortableHead pathname={pathname} params={params} column="createdAt" current={sort} dir={dir}>
                    Создан
                  </SortableHead>
                  <TableHead className="w-40" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="pl-4">
                      <div className="font-medium">{order.user.name}</div>
                      <div className="text-sm text-muted-foreground">{order.user.email}</div>
                    </TableCell>
                    <TableCell>{order.title}</TableCell>
                    <TableCell>{formatMoney(order.amount.toNumber())}</TableCell>
                    <TableCell>
                      <Badge variant={order.status === "paid" ? "default" : order.status === "failed" ? "destructive" : "outline"}>
                        {orderStatusLabel(order.status)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{getProviderByName(order.provider)?.title ?? order.provider}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDateTime(order.createdAt)}</TableCell>
                    <TableCell className="pr-4 text-right">
                      <OrderActions orderId={order.id} status={order.status} />
                    </TableCell>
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
