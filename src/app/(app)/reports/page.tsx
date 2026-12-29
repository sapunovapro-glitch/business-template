import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { REPORT_METRICS } from "@/lib/report-text";
import { buildReport, getReportSettings } from "@/lib/reports";
import { SCHOOL_TIME_ZONE } from "@/lib/schedule";
import { requirePermission } from "@/lib/session";
import { botToken } from "@/lib/telegram";
import { ReportSettingsForm, SendNowButtons } from "./report-forms";

// Утренняя сводка (модуль автоматизации, урок 6): когда присылать, какие цифры, кому.

export const metadata: Metadata = { title: "Сводки" };

export default async function ReportsPage() {
  await requirePermission("reports.manage");
  const [settings, runs, preview] = await Promise.all([
    getReportSettings(),
    db.reportRun.findMany({ orderBy: { createdAt: "desc" }, take: 10 }),
    buildReport("daily", new Date(), true),
  ]);

  return (
    <>
      <PageHeader
        title="Сводки"
        description={
          botToken()
            ? `Каждое утро в бот школы — цифры за вчера и выводы. Время — ${SCHOOL_TIME_ZONE}.`
            : "Бот школы ещё не подключён: сводке некуда приходить (TELEGRAM_BOT_TOKEN в .env)."
        }
        actions={<SendNowButtons />}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Настройки</CardTitle>
          </CardHeader>
          <CardContent>
            <ReportSettingsForm
              settings={{
                enabled: settings.enabled,
                dailyTime: settings.dailyTime,
                weekly: settings.weekly,
                managersToo: settings.managersToo,
                metrics: settings.metrics,
              }}
              metrics={REPORT_METRICS}
            />
          </CardContent>
        </Card>
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Так выглядит сводка за вчера</CardTitle>
              <CardDescription>Цифры считаются тем же способом, что на дашборде</CardDescription>
            </CardHeader>
            <CardContent>
              <pre className="font-sans text-sm whitespace-pre-wrap" data-testid="report-preview">
                {preview.expert}
              </pre>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Отправлено по расписанию</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1 text-sm">
              {runs.length === 0 ? (
                <span className="text-muted-foreground">Пока ничего</span>
              ) : (
                runs.map((r) => (
                  <div key={r.id} className="flex justify-between gap-2">
                    <span>
                      {r.kind === "daily" ? "За день" : "За неделю"} · {r.periodKey}
                    </span>
                    <span className="text-muted-foreground">
                      {formatDateTime(r.createdAt)} · получили {r.sentTo}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
