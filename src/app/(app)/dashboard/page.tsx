import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard, GraduationCap, Inbox, Receipt, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { Prisma } from "@/generated/prisma/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatMoney, formatNumber } from "@/lib/format";
import { LEAD_STATUS_LABELS } from "@/lib/leads";
import { averageCheck, change, fillSeries, parsePeriod, percent, PERIODS, periodRange, type Period } from "@/lib/metrics";
import { can } from "@/lib/roles";
import { dateKey, SCHOOL_TIME_ZONE } from "@/lib/schedule";
import { requirePermission } from "@/lib/session";
import { getParam } from "@/lib/table-params";
import { RevenueChart, SalesByCourseChart } from "./charts";

// Дашборд (урок 8): главные цифры школы на одном экране.
// Эксперт видит деньги всей школы, куратор — только результаты по своим заявкам.

export const metadata: Metadata = { title: "Обзор" };

const dayLabel = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: SCHOOL_TIME_ZONE });
const monthLabel = new Intl.DateTimeFormat("ru-RU", { month: "short", year: "numeric", timeZone: SCHOOL_TIME_ZONE });

/** Подписи оси времени: дни периода или последние 12 месяцев */
function timeKeys(period: Period, start: Date, now: Date): { key: string; label: string }[] {
  if (PERIODS[period].bucket === "month") {
    return Array.from({ length: 12 }, (_, i) => {
      const date = new Date(now.getFullYear(), now.getMonth() - 11 + i, 15);
      return { key: dateKey(date).slice(0, 7), label: monthLabel.format(date) };
    });
  }
  const days = PERIODS[period].days;
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(start.getTime() + (i + 1) * 24 * 60 * 60_000);
    return { key: dateKey(date), label: dayLabel.format(date) };
  });
}

function PeriodSwitch({ period }: { period: Period }) {
  return (
    <div className="flex gap-1" role="group" aria-label="Период">
      {(Object.keys(PERIODS) as Period[]).map((p) => (
        <Button key={p} size="sm" variant={p === period ? "default" : "outline"} render={<Link href={`/dashboard?period=${p}`} />}>
          {PERIODS[p].label}
        </Button>
      ))}
    </div>
  );
}

function Stat({ title, value, icon: Icon, hint, delta }: { title: string; value: string; icon: typeof Wallet; hint?: string; delta?: number | null }) {
  return (
    <Card data-testid="stat">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardDescription>{title}</CardDescription>
        <Icon className="size-4 text-muted-foreground" />
      </CardHeader>
      <CardContent className="grid gap-1">
        <p className="text-3xl font-semibold tabular-nums">{value}</p>
        {delta !== undefined && delta !== null && (
          <p className={`flex items-center gap-1 text-sm ${delta >= 0 ? "text-emerald-600" : "text-destructive"}`}>
            {delta >= 0 ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
            {delta > 0 ? "+" : ""}
            {delta}% к прошлому периоду
          </p>
        )}
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requirePermission("dashboard.view");
  const params = await searchParams;
  const period = parsePeriod(getParam(params, "period"));
  const now = new Date();
  const { start, previousStart } = periodRange(period, now);

  if (!can(user.role, "revenue.view")) {
    return <CuratorDashboard userId={user.id} period={period} start={start} />;
  }

  const paidIn = (from: Date, to: Date): Prisma.OrderWhereInput => ({ status: "paid", paidAt: { gte: from, lt: to } });
  const bucket = PERIODS[period].bucket;
  const unit = Prisma.raw(bucket === "month" ? "'month'" : "'day'");
  const format = Prisma.raw(bucket === "month" ? "'YYYY-MM'" : "'YYYY-MM-DD'");

  const [revenueNow, revenuePrev, courseSales, newStudents, leadsCreated, leadsPaid, series, byCourse] = await Promise.all([
    db.order.aggregate({ where: paidIn(start, now), _sum: { amount: true }, _count: true }),
    db.order.aggregate({ where: paidIn(previousStart, start), _sum: { amount: true } }),
    db.order.count({ where: { ...paidIn(start, now), courseId: { not: null } } }),
    db.user.count({ where: { role: "client", createdAt: { gte: start } } }),
    db.lead.count({ where: { createdAt: { gte: start } } }),
    db.lead.count({ where: { createdAt: { gte: start }, status: "paid" } }),
    // Выручка по дням (или месяцам) по времени школы
    db.$queryRaw<{ key: string; value: number }[]>`
      SELECT to_char(date_trunc(${unit}, ("paidAt" AT TIME ZONE 'UTC') AT TIME ZONE ${SCHOOL_TIME_ZONE}), ${format}) AS key,
             SUM(amount)::float AS value
      FROM "order"
      WHERE status = 'paid' AND "paidAt" >= ${start}
      GROUP BY 1`,
    db.order.groupBy({
      by: ["courseId"],
      where: { ...paidIn(start, now), courseId: { not: null } },
      _count: true,
      orderBy: { _count: { courseId: "desc" } },
      take: 8,
    }),
  ]);

  const revenue = revenueNow._sum.amount?.toNumber() ?? 0;
  const keys = timeKeys(period, start, now);
  const chart = fillSeries(
    keys.map((k) => k.key),
    series,
  ).map((point, i) => ({ label: keys[i].label, revenue: point.value }));
  const titles = new Map(
    (await db.course.findMany({ where: { id: { in: byCourse.map((c) => c.courseId!) } }, select: { id: true, title: true } })).map((c) => [c.id, c.title]),
  );
  const sales = byCourse.map((c) => ({ title: titles.get(c.courseId!) ?? "Курс удалён", sales: c._count }));

  return (
    <>
      <PageHeader title="Обзор" description="Главные цифры школы" actions={<PeriodSwitch period={period} />} />

      {/* Три цифры, которые эксперт смотрит каждое утро */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat title="Выручка" value={formatMoney(revenue)} icon={Wallet} delta={change(revenue, revenuePrev._sum.amount?.toNumber() ?? 0)} />
        <Stat title="Продажи курсов" value={formatNumber(courseSales)} icon={CreditCard} />
        <Stat title="Новые ученики" value={formatNumber(newStudents)} icon={GraduationCap} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Stat title="Средний чек" value={formatMoney(averageCheck(revenue, revenueNow._count))} icon={Receipt} hint={`Оплат: ${revenueNow._count}`} />
        <Stat
          title="Заявки → оплаты"
          value={`${percent(leadsPaid, leadsCreated)}%`}
          icon={Inbox}
          hint={`${leadsPaid} из ${leadsCreated} новых заявок дошли до оплаты`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Выручка</CardTitle>
            <CardDescription>{bucket === "month" ? "По месяцам за год" : `По дням за ${PERIODS[period].days} дней`}</CardDescription>
          </CardHeader>
          <CardContent>
            <RevenueChart data={chart} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Продажи по курсам</CardTitle>
            <CardDescription>За выбранный период</CardDescription>
          </CardHeader>
          <CardContent>
            {sales.length === 0 ? <p className="text-sm text-muted-foreground">Продаж пока нет</p> : <SalesByCourseChart data={sales} />}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

/** Куратор видит только результаты по своим заявкам — без денег школы. */
async function CuratorDashboard({ userId, period, start }: { userId: string; period: Period; start: Date }) {
  const [byStatus, created] = await Promise.all([
    db.lead.groupBy({ by: ["status"], where: { assigneeId: userId }, _count: true }),
    db.lead.count({ where: { assigneeId: userId, createdAt: { gte: start } } }),
  ]);
  const count = (status: string) => byStatus.find((s) => s.status === status)?._count ?? 0;
  const total = byStatus.reduce((sum, s) => sum + s._count, 0);

  return (
    <>
      <PageHeader title="Обзор" description="Ваши заявки и результаты" actions={<PeriodSwitch period={period} />} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat title="Новых заявок за период" value={formatNumber(created)} icon={Inbox} />
        <Stat title="В работе сейчас" value={formatNumber(count("new") + count("consultation") + count("awaiting_payment"))} icon={TrendingUp} />
        <Stat title="Дошли до оплаты" value={`${percent(count("paid"), total)}%`} icon={CreditCard} hint={`${count("paid")} из ${total} ваших заявок`} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Мои заявки по статусам</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm">
          {Object.entries(LEAD_STATUS_LABELS).map(([status, label]) => (
            <Link key={status} href={`/leads?status=${status}`} className="flex justify-between rounded-md px-2 py-1 hover:bg-muted">
              <span>{label}</span>
              <span className="font-medium tabular-nums">{count(status)}</span>
            </Link>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
