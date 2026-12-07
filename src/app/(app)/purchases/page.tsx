import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/data-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { formatDateTime, formatMoney } from "@/lib/format";
import { getActiveProvider, orderStatusLabel } from "@/lib/payments";
import { requirePermission } from "@/lib/session";
import { getParam } from "@/lib/table-params";
import { BuyButton } from "./buy-button";

// «Купить курс» (урок 4): ученик выбирает курс и оплачивает.
// Ниже — история его оплат. Ученик видит только свои заказы.

export const metadata: Metadata = { title: "Купить курс" };

export default async function PurchasesPage({ searchParams }: PageProps<"/purchases">) {
  const user = await requirePermission("purchases.view");
  const params = await searchParams;
  const orderId = getParam(params, "order");
  const provider = getActiveProvider();

  const [courses, orders] = await Promise.all([
    db.course.findMany({ where: { published: true }, orderBy: { createdAt: "asc" } }),
    db.order.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  const paidCourseIds = new Set(orders.filter((o) => o.status === "paid").map((o) => o.courseId));
  // Результат оплаты показываем по заказу из базы, а не по адресу страницы
  const returned = orderId ? orders.find((o) => o.id === orderId) : undefined;

  return (
    <>
      <PageHeader title="Купить курс" description="Выберите курс и оплатите картой" />

      {returned?.status === "paid" && (
        <Alert>
          <CheckCircle2 />
          <AlertTitle>Оплата прошла</AlertTitle>
          <AlertDescription>
            Курс «{returned.title}» оплачен. Спасибо!{" "}
            {returned.courseId && (
              <Link href={`/learn/${returned.courseId}`} className="underline">
                Перейти к урокам
              </Link>
            )}
          </AlertDescription>
        </Alert>
      )}
      {returned?.status === "pending" && (
        <Alert>
          <Clock />
          <AlertTitle>Ждём подтверждение от банка</AlertTitle>
          <AlertDescription>
            {provider.automatic
              ? "Обычно это занимает несколько секунд. Обновите страницу."
              : "Эксперт отметит оплату, как только деньги поступят."}
          </AlertDescription>
        </Alert>
      )}
      {returned?.status === "failed" && (
        <Alert variant="destructive">
          <XCircle />
          <AlertTitle>Оплата не прошла</AlertTitle>
          <AlertDescription>Деньги не списаны. Попробуйте ещё раз или другой картой.</AlertDescription>
        </Alert>
      )}

      {courses.length === 0 ? (
        <EmptyState title="Курсов пока нет" description="Загляните позже" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <Card key={course.id} data-testid="course-card">
              <CardHeader>
                <CardTitle>{course.title}</CardTitle>
                {course.durationWeeks && <CardDescription>{course.durationWeeks} нед.</CardDescription>}
              </CardHeader>
              <CardContent className="flex-1 text-sm text-muted-foreground">{course.description}</CardContent>
              <CardFooter className="flex items-center justify-between gap-2">
                <span className="text-lg font-semibold">{formatMoney(course.price.toNumber())}</span>
                {paidCourseIds.has(course.id) ? (
                  <Badge variant="secondary">Оплачен</Badge>
                ) : (
                  <BuyButton courseId={course.id} />
                )}
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      <h2 className="mt-4 text-lg font-semibold">Мои оплаты</h2>
      {orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">Оплат пока не было.</p>
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Курс</TableHead>
                  <TableHead>Сумма</TableHead>
                  <TableHead>Статус</TableHead>
                  <TableHead>Дата</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="pl-4 font-medium">{order.title}</TableCell>
                    <TableCell>{formatMoney(order.amount.toNumber())}</TableCell>
                    <TableCell>
                      <Badge variant={order.status === "paid" ? "default" : order.status === "failed" ? "destructive" : "outline"}>
                        {orderStatusLabel(order.status)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{formatDateTime(order.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
