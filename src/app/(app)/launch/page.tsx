import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert, CircleCheck, CircleX } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { launchChecks, launchSummary, type LaunchStatus } from "@/lib/launch";
import { getOperator } from "@/lib/legal";
import { requirePermission } from "@/lib/session";

// «Перед запуском» (урок 10): эксперт видит, что ещё не готово к работе с настоящими клиентами.
// Значения ключей и паролей не показываем — только «заполнено / нет».

export const metadata: Metadata = { title: "Перед запуском" };
export const dynamic = "force-dynamic";

const DEMO_EMAILS = ["anna@example.com", "oleg@example.com", "maria@example.com"];

const ICON: Record<LaunchStatus, React.ReactNode> = {
  ok: <CircleCheck className="size-5 shrink-0 text-green-600" aria-label="Готово" />,
  warn: <CircleAlert className="size-5 shrink-0 text-amber-500" aria-label="Желательно" />,
  bad: <CircleX className="size-5 shrink-0 text-destructive" aria-label="Не готово" />,
};

export default async function LaunchPage() {
  await requirePermission("launch.view");
  const [demoUsers, demoCourses, publishedCourses] = await Promise.all([
    db.user.count({ where: { email: { in: DEMO_EMAILS } } }),
    db.course.count({ where: { id: { startsWith: "demo-" }, published: true } }),
    db.course.count({ where: { published: true } }),
  ]);
  const checks = launchChecks({ env: process.env, operator: getOperator(), demoUsers, demoCourses, publishedCourses });
  const summary = launchSummary(checks);

  return (
    <>
      <PageHeader title="Перед запуском" description="Что проверить, прежде чем звать настоящих клиентов" />

      <Alert variant={summary === "bad" ? "destructive" : "default"} data-testid="launch-summary">
        <AlertTitle>
          {summary === "ok" ? "Всё готово к запуску" : summary === "warn" ? "Можно запускать, но есть пожелания" : "Пока рано запускать"}
        </AlertTitle>
        <AlertDescription>
          Красное — обязательно исправить, жёлтое — желательно. Настройки меняются в файле .env на сервере (см. DEPLOY.md).
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle>Проверяется автоматически</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-4">
            {checks.map((c) => (
              <li key={c.id} className="flex gap-3" data-testid={`launch-${c.id}`} data-status={c.status}>
                {ICON[c.status]}
                <div className="grid gap-0.5">
                  <span className="font-medium">{c.title}</span>
                  <span className="text-sm text-muted-foreground">{c.hint}</span>
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Проверить руками</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm">
          <p>1. Резервные копии делаются каждую ночь, и одна копия уже восстановлена на тестовой версии.</p>
          <p>2. Оплата на небольшую сумму и возврат прошли, заказ стал «Оплачен», затем «Возврат».</p>
          <p>
            3. Проверьте тексты{" "}
            <Link href="/offer" target="_blank" className="underline underline-offset-4">
              оферты
            </Link>{" "}
            и{" "}
            <Link href="/privacy" target="_blank" className="underline underline-offset-4">
              политики
            </Link>{" "}
            с юристом; уведомление в Роскомнадзор подано.
          </p>
          <p>4. Весь сервис пройден с телефона по чек-листу приёмки (CHECKLIST.md).</p>
        </CardContent>
      </Card>
    </>
  );
}
