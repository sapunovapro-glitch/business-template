import type { Metadata } from "next";
import type { Prisma } from "@/generated/prisma/client";
import { PageHeader } from "@/components/page-header";
import { EmptyState, Pagination, TableToolbar } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { can } from "@/lib/roles";
import { SCHOOL_TIME_ZONE } from "@/lib/schedule";
import { requirePermission } from "@/lib/session";
import { getParam, getTableParams } from "@/lib/table-params";
import { BookingRowActions } from "./booking-row-actions";

// Раздел «Записи» (урок 5): все записи на консультации.
// Видят эксперт и кураторы, отменяет и переносит эксперт.

export const metadata: Metadata = { title: "Записи" };

export default async function BookingsPage({ searchParams }: PageProps<"/bookings">) {
  const user = await requirePermission("bookings.view");
  const canManage = can(user.role, "bookings.manage");
  const params = await searchParams;
  const { q, page, skip, take } = getTableParams(params, ["startsAt"] as const, "startsAt");
  const show = getParam(params, "show") ?? "upcoming";
  const now = new Date();

  const where: Prisma.BookingWhereInput = {
    ...(q && {
      OR: [
        { user: { name: { contains: q, mode: "insensitive" } } },
        { user: { email: { contains: q, mode: "insensitive" } } },
        { type: { title: { contains: q, mode: "insensitive" } } },
      ],
    }),
    ...(show === "upcoming" && { status: "active", startsAt: { gte: now } }),
    ...(show === "past" && { status: "active", startsAt: { lt: now } }),
    ...(show === "canceled" && { status: "canceled" }),
  };

  const [bookings, total] = await Promise.all([
    db.booking.findMany({
      where,
      // Предстоящие — ближайшие сверху, остальные — последние сверху
      orderBy: { startsAt: show === "upcoming" ? "asc" : "desc" },
      skip,
      take,
      include: {
        user: { select: { name: true, email: true } },
        type: { select: { title: true, price: true } },
        orders: { select: { status: true } },
      },
    }),
    db.booking.count({ where }),
  ]);

  const pathname = "/bookings";

  return (
    <>
      <PageHeader title="Записи" description="Консультации учеников с экспертом" />
      <TableToolbar pathname={pathname} q={q} placeholder="Ученик, почта или консультация">
        <NativeSelect name="show" defaultValue={show} className="sm:w-44" aria-label="Какие записи">
          <option value="upcoming">Предстоящие</option>
          <option value="past">Прошедшие</option>
          <option value="canceled">Отменённые</option>
          <option value="all">Все</option>
        </NativeSelect>
      </TableToolbar>

      {bookings.length === 0 ? (
        <EmptyState title="Записей нет" description="Здесь появятся записи учеников" />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Когда</TableHead>
                  <TableHead>Ученик</TableHead>
                  <TableHead>Консультация</TableHead>
                  <TableHead>Оплата</TableHead>
                  <TableHead>Комментарий</TableHead>
                  {canManage && <TableHead className="w-40" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {bookings.map((b) => {
                  const paid = b.orders.some((o) => o.status === "paid");
                  return (
                    <TableRow key={b.id}>
                      <TableCell className="pl-4 font-medium whitespace-nowrap">
                        {formatDateTime(b.startsAt)}
                        {b.status === "canceled" && (
                          <Badge variant="secondary" className="ml-2">
                            Отменена
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <div>{b.user.name}</div>
                        <div className="text-sm text-muted-foreground">{b.user.email}</div>
                      </TableCell>
                      <TableCell>{b.type.title}</TableCell>
                      <TableCell>
                        {b.type.price.isZero() ? (
                          <span className="text-muted-foreground">Бесплатно</span>
                        ) : paid ? (
                          <Badge>Оплачена</Badge>
                        ) : (
                          <Badge variant="outline">Не оплачена</Badge>
                        )}
                      </TableCell>
                      <TableCell className="max-w-56 truncate text-muted-foreground">{b.comment || "—"}</TableCell>
                      {canManage && (
                        <TableCell className="pr-4">
                          {b.status === "active" && b.startsAt > now && (
                            <BookingRowActions bookingId={b.id} timeZone={SCHOOL_TIME_ZONE} />
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      <Pagination pathname={pathname} params={params} page={page} total={total} />
    </>
  );
}
