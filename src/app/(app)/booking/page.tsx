import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/data-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { getAvailableSlots, groupByDay } from "@/lib/booking";
import { formatDateTime, formatMoney } from "@/lib/format";
import { SCHOOL_TIME_ZONE } from "@/lib/schedule";
import { requirePermission } from "@/lib/session";
import { getParam } from "@/lib/table-params";
import { ConfirmBookingDialog } from "./confirm-booking-dialog";
import { MyBookingActions } from "./my-booking-actions";

// «Записаться на консультацию» (урок 5): консультация → день → время → подтверждение → оплата.
// Ниже — «Мои записи». Ученик видит только свои записи и не видит, кто занял другое время.

export const metadata: Metadata = { title: "Запись на консультацию" };

const dayFormat = new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "numeric", month: "long", timeZone: SCHOOL_TIME_ZONE });
const timeFormat = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: SCHOOL_TIME_ZONE });

function priceLabel(price: { isZero(): boolean; toNumber(): number }) {
  return price.isZero() ? "Бесплатно" : formatMoney(price.toNumber());
}

export default async function BookingPage({ searchParams }: PageProps<"/booking">) {
  const user = await requirePermission("booking.create");
  const params = await searchParams;
  const typeId = getParam(params, "type");
  const day = getParam(params, "day");
  const orderId = getParam(params, "order");

  const [types, myBookings] = await Promise.all([
    db.consultationType.findMany({ where: { active: true }, orderBy: { createdAt: "asc" } }),
    db.booking.findMany({
      where: { userId: user.id },
      orderBy: { startsAt: "desc" },
      take: 30,
      include: { type: true, orders: { select: { id: true, status: true } } },
    }),
  ]);

  const type = types.find((t) => t.id === typeId);
  const days = type ? groupByDay(await getAvailableSlots(type.durationMinutes)) : null;
  const daySlots = day && days ? days.get(day) : undefined;
  const returnedOrder = orderId ? myBookings.flatMap((b) => b.orders).find((o) => o.id === orderId) : undefined;
  const now = new Date();

  return (
    <>
      <PageHeader title="Запись на консультацию" description="Выберите консультацию, день и удобное время" />

      {returnedOrder?.status === "paid" && (
        <Alert>
          <CheckCircle2 />
          <AlertTitle>Консультация оплачена</AlertTitle>
          <AlertDescription>Ждём вас в назначенное время.</AlertDescription>
        </Alert>
      )}
      {returnedOrder?.status === "pending" && (
        <Alert>
          <Clock />
          <AlertTitle>Ждём подтверждение оплаты</AlertTitle>
          <AlertDescription>Обычно это несколько секунд. Обновите страницу.</AlertDescription>
        </Alert>
      )}
      {returnedOrder?.status === "failed" && (
        <Alert variant="destructive">
          <XCircle />
          <AlertTitle>Оплата не прошла</AlertTitle>
          <AlertDescription>Запись сохранена — оплатить можно ниже, в «Моих записях».</AlertDescription>
        </Alert>
      )}

      {/* Шаг 1. Консультация */}
      {types.length === 0 ? (
        <EmptyState title="Запись пока закрыта" description="Эксперт ещё не открыл расписание" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {types.map((t) => (
            <Card key={t.id} data-testid="consultation-type" className={t.id === typeId ? "ring-2 ring-primary" : undefined}>
              <CardHeader>
                <CardTitle>{t.title}</CardTitle>
                <CardDescription>
                  {t.durationMinutes} мин · {priceLabel(t.price)}
                </CardDescription>
              </CardHeader>
              {t.description && <CardContent className="flex-1 text-sm text-muted-foreground">{t.description}</CardContent>}
              <CardFooter>
                <Button
                  variant={t.id === typeId ? "default" : "outline"}
                  render={<Link href={`/booking?type=${t.id}`} />}
                  className="w-full"
                >
                  Выбрать
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      {/* Шаг 2. День */}
      {type && days && (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Выберите день</h2>
          {days.size === 0 ? (
            <p className="text-sm text-muted-foreground">Свободного времени на ближайшие две недели нет.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {[...days.entries()].map(([key, slots]) => (
                <Button
                  key={key}
                  variant={key === day ? "default" : "outline"}
                  render={<Link href={`/booking?type=${type.id}&day=${key}`} />}
                >
                  {dayFormat.format(slots[0].start)}
                </Button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Шаг 3. Время */}
      {type && daySlots && (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Выберите время</h2>
          <div className="flex flex-wrap gap-2">
            {daySlots.map((slot) => (
              <ConfirmBookingDialog
                key={slot.start.toISOString()}
                typeId={type.id}
                startsAt={slot.start.toISOString()}
                timeLabel={timeFormat.format(slot.start)}
                summary={`${type.title}, ${dayFormat.format(slot.start)}, ${timeFormat.format(slot.start)}`}
                priceLabel={priceLabel(type.price)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Мои записи */}
      <h2 className="mt-4 text-lg font-semibold">Мои записи</h2>
      {myBookings.length === 0 ? (
        <p className="text-sm text-muted-foreground">Записей пока нет.</p>
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Консультация</TableHead>
                  <TableHead>Когда</TableHead>
                  <TableHead>Статус</TableHead>
                  <TableHead>Оплата</TableHead>
                  <TableHead className="w-48" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {myBookings.map((b) => {
                  const paid = b.orders.some((o) => o.status === "paid");
                  const free = b.type.price.isZero();
                  const upcoming = b.status === "active" && b.startsAt > now;
                  return (
                    <TableRow key={b.id}>
                      <TableCell className="pl-4 font-medium">{b.type.title}</TableCell>
                      <TableCell>{formatDateTime(b.startsAt)}</TableCell>
                      <TableCell>
                        {b.status === "canceled" ? (
                          <Badge variant="secondary">Отменена</Badge>
                        ) : upcoming ? (
                          <Badge variant="outline">Предстоит</Badge>
                        ) : (
                          <Badge variant="secondary">Прошла</Badge>
                        )}
                      </TableCell>
                      <TableCell>{free ? "Бесплатно" : paid ? <Badge>Оплачена</Badge> : <Badge variant="outline">Не оплачена</Badge>}</TableCell>
                      <TableCell className="pr-4">
                        <MyBookingActions bookingId={b.id} canPay={upcoming && !free && !paid} canCancel={upcoming} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
