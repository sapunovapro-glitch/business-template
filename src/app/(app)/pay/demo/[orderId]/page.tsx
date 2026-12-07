import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { DemoPayButtons } from "./demo-pay-buttons";

// Страница учебной кассы. Изображает страницу оплаты банка.

export const metadata: Metadata = { title: "Учебная касса" };

export default async function DemoPayPage({ params }: PageProps<"/pay/demo/[orderId]">) {
  const user = await requireUser();
  const { orderId } = await params;
  // Чужой заказ — «не найдено»
  const order = await db.order.findFirst({ where: { id: orderId, userId: user.id, provider: "demo" } });
  if (!order) notFound();

  return (
    <div className="mx-auto w-full max-w-md py-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GraduationCap className="size-5" />
            Учебная касса
          </CardTitle>
          <CardDescription>Тренажёр вместо банка: всё как по-настоящему, но деньги не списываются</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div>
            <div className="text-sm text-muted-foreground">Оплата</div>
            <div className="font-medium">{order.title}</div>
          </div>
          <div className="text-3xl font-semibold">{formatMoney(order.amount.toNumber())}</div>
          {order.status === "pending" || order.status === "failed" ? (
            <DemoPayButtons orderId={order.id} />
          ) : (
            <Alert>
              <AlertTitle>Этот заказ уже обработан</AlertTitle>
              <AlertDescription>Повторная оплата не нужна.</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
