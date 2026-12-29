"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { isPublicUrl } from "@/lib/market-text";
import { buildMarketReport, collectAll } from "@/lib/market";
import { checkPermission } from "@/lib/session";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// Конкуренты (модуль автоматизации, урок 7). Только эксперт.

const MAX_COMPETITORS = 10;

const addSchema = z.object({
  name: z.string().trim().min(1, "Как называется школа").max(100),
  url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => isPublicUrl(v), "Нужна ссылка на открытую страницу, начинается с https://"),
});

export async function addCompetitor(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("competitors.manage");
  if (!access.ok) return access;
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  try {
    if ((await db.competitor.count()) >= MAX_COMPETITORS) return { ok: false, error: `Не больше ${MAX_COMPETITORS} конкурентов` };
    const url = new URL(parsed.data.url).toString();
    if (await db.competitor.findUnique({ where: { url } })) return { ok: false, error: "Эта страница уже есть в списке" };
    const competitor = await db.competitor.create({ data: { name: parsed.data.name, url } });
    await logAction({ userId: access.user.id, action: "competitor.added", entity: "competitor", entityId: competitor.id, details: { name: competitor.name } });
    revalidatePath("/competitors");
    return { ok: true, message: "Добавлено. Нажмите «Собрать сейчас», чтобы заполнить таблицу" };
  } catch (error) {
    return unexpectedError("competitors.add", error);
  }
}

export async function deleteCompetitor(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("competitors.manage");
  if (!access.ok) return access;
  const parsed = z.object({ id: z.string().min(1).max(50) }).safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  try {
    const competitor = await db.competitor.findUnique({ where: { id: parsed.data.id } });
    if (!competitor) return { ok: false, error: "Не найдено" };
    await db.competitor.delete({ where: { id: competitor.id } });
    await logAction({ userId: access.user.id, action: "competitor.deleted", entity: "competitor", entityId: competitor.id, details: { name: competitor.name } });
    revalidatePath("/competitors");
    return { ok: true, message: "Удалено вместе с историей цен" };
  } catch (error) {
    return unexpectedError("competitors.delete", error);
  }
}

/** «Собрать сейчас»: открыть страницы, заполнить таблицу и сделать отчёт. Не чаще раза в 2 минуты. */
export async function collectNow(): Promise<ActionResult> {
  const access = await checkPermission("competitors.manage");
  if (!access.ok) return access;
  try {
    const recent = await db.competitorSnapshot.count({ where: { fetchedAt: { gte: new Date(Date.now() - 2 * 60_000) } } });
    if (recent > 0) return { ok: false, error: "Данные только что собраны. Подождите пару минут — так мы не нагружаем сайты конкурентов" };
    const result = await collectAll();
    await buildMarketReport();
    await logAction({ userId: access.user.id, action: "market.report", entity: "market_report", details: { собрано: result.ok, ошибок: result.failed } });
    revalidatePath("/competitors");
    return result.failed
      ? { ok: true, message: `Собрано: ${result.ok}, не открылось: ${result.failed} — причина в списке слева` }
      : { ok: true, message: `Готово: собрано страниц — ${result.ok}` };
  } catch (error) {
    return unexpectedError("competitors.collect", error);
  }
}
