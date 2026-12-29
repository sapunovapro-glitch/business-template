"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { REPORT_METRICS, parseTime, type ReportMetric } from "@/lib/report-text";
import { sendReport } from "@/lib/reports";
import { checkPermission } from "@/lib/session";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// Настройки утренней сводки (модуль автоматизации, урок 6). Только эксперт.

const checkbox = z.preprocess((v) => v === "on" || v === true, z.boolean());
const metricKeys = Object.keys(REPORT_METRICS) as [ReportMetric, ...ReportMetric[]];

const schema = z.object({
  enabled: checkbox,
  dailyTime: z.string().refine((v) => parseTime(v) !== null, "Время в виде 09:00"),
  weekly: checkbox,
  managersToo: checkbox,
  metrics: z.array(z.enum(metricKeys)).min(1, "Выберите хотя бы один показатель").max(metricKeys.length),
});

export async function saveReportSettings(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("reports.manage");
  if (!access.ok) return access;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  try {
    const data = { ...parsed.data, metrics: [...new Set(parsed.data.metrics)] };
    await db.reportSettings.upsert({ where: { id: "main" }, create: { id: "main", ...data }, update: data });
    await logAction({
      userId: access.user.id,
      action: "report.settings_changed",
      entity: "report",
      details: { time: data.dailyTime, on: data.enabled ? "да" : "нет" },
    });
    revalidatePath("/reports");
    return { ok: true, message: data.enabled ? `Сохранено. Сводка будет приходить в ${data.dailyTime}` : "Сохранено. Сводка выключена" };
  } catch (error) {
    return unexpectedError("reports.save", error);
  }
}

export async function sendReportNow(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("reports.manage");
  if (!access.ok) return access;
  const parsed = z.object({ kind: z.enum(["daily", "weekly"]) }).safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  try {
    const result = await sendReport(parsed.data.kind, { actorId: access.user.id });
    if ("skipped" in result && result.skipped) return { ok: false, error: result.skipped };
    if (result.sent === 0) return { ok: false, error: "Некому отправить: подключите Telegram в профиле" };
    return { ok: true, message: `Отправлено в Telegram: ${result.sent}` };
  } catch (error) {
    return unexpectedError("reports.send", error);
  }
}
