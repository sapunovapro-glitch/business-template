import type { Metadata } from "next";
import { FileText, History, UserPlus, Users } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { auditActionLabel } from "@/lib/audit";
import { db } from "@/lib/db";
import { formatDateTime, formatNumber } from "@/lib/format";
import { requirePermission } from "@/lib/session";
import { ActivityChart } from "./activity-chart";

// Обзор для владельца и менеджеров: главные цифры + график + последние события.
// В своём продукте замените цифры на важные для бизнеса: выручка, заказы, средний чек.

export const metadata: Metadata = { title: "Обзор" };

const DAYS = 14;
const TIME_ZONE = process.env.TIME_ZONE || "Europe/Moscow";

export default async function DashboardPage() {
  await requirePermission("dashboard.view");

  const now = new Date();
  const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const periodStart = new Date(now.getTime() - (DAYS - 1) * 24 * 60 * 60 * 1000);
  const dayStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [usersTotal, usersNew, filesTotal, actionsToday, recent, daily] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { createdAt: { gte: monthAgo } } }),
    db.fileUpload.count(),
    db.auditLog.count({ where: { createdAt: { gte: dayStart } } }),
    db.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { user: { select: { name: true } } },
    }),
    // Сколько действий было в каждый из последних дней (по местному времени)
    db.$queryRaw<{ day: string; count: number }[]>`
      SELECT to_char(date_trunc('day', ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TIME_ZONE}), 'YYYY-MM-DD') AS day,
             COUNT(*)::int AS count
      FROM audit_log
      WHERE "createdAt" >= ${periodStart}
      GROUP BY 1
      ORDER BY 1`,
  ]);

  const byDay = new Map(daily.map((row) => [row.day, row.count]));
  const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });
  const dayLabel = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: TIME_ZONE });
  const chartData = Array.from({ length: DAYS }, (_, i) => {
    const date = new Date(periodStart.getTime() + i * 24 * 60 * 60 * 1000);
    return { day: dayLabel.format(date), actions: byDay.get(dayKey.format(date)) ?? 0 };
  });

  const stats = [
    { title: "Пользователей", value: usersTotal, icon: Users },
    { title: "Новых за 30 дней", value: usersNew, icon: UserPlus },
    { title: "Файлов", value: filesTotal, icon: FileText },
    { title: "Действий за сутки", value: actionsToday, icon: History },
  ];

  return (
    <>
      <PageHeader title="Обзор" description="Главное о работе сервиса" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.title}>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardDescription>{stat.title}</CardDescription>
              <stat.icon className="size-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-semibold tabular-nums">{formatNumber(stat.value)}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Активность</CardTitle>
            <CardDescription>Действия пользователей за {DAYS} дней</CardDescription>
          </CardHeader>
          <CardContent>
            <ActivityChart data={chartData} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Последние события</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {recent.length === 0 && <p className="text-sm text-muted-foreground">Пока ничего не происходило</p>}
            {recent.map((log) => (
              <div key={log.id} className="grid gap-0.5 text-sm">
                <span>
                  <span className="font-medium">{log.user?.name ?? "Система"}</span> · {auditActionLabel(log.action)}
                </span>
                <span className="text-xs text-muted-foreground">{formatDateTime(log.createdAt)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
