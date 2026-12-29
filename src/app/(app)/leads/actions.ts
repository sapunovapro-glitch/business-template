"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { leadScope } from "@/lib/lead-access";
import { LEAD_SOURCES, LEAD_STATUSES, leadStatusLabel, normalizePhone, parseCsv, rowsToLeads } from "@/lib/leads";
import { can } from "@/lib/roles";
import { checkPermission, getRequestIp } from "@/lib/session";
import { siteUrl } from "@/lib/payments";
import { notifyTelegram } from "@/lib/telegram";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// Действия с заявками (урок 7). Куратор работает только со своими заявками,
// чужая заявка для него — «не найдена».

const emptyToUndefined = (value: unknown) => (value === "" || value === null ? undefined : value);

const createSchema = z.object({
  name: z.string().trim().min(1, "Укажите имя").max(100),
  phone: z.string().trim().min(1, "Укажите телефон"),
  email: z.preprocess(emptyToUndefined, z.email("Неверная почта").optional()),
  source: z.enum(LEAD_SOURCES),
  courseId: z.preprocess(emptyToUndefined, z.string().optional()),
  comment: z.string().trim().max(1000).default(""),
});

/** Заявка, принятая по телефону или в мессенджере, — заводит сотрудник. */
export async function createLead(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("leads.view");
  if (!access.ok) return access;
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return { ok: false, error: "Проверьте телефон", fieldErrors: { phone: "Неверный телефон" } };

  try {
    const course = parsed.data.courseId
      ? await db.course.findUnique({ where: { id: parsed.data.courseId }, select: { id: true } })
      : null;
    const lead = await db.lead.create({
      data: {
        name: parsed.data.name,
        phone,
        email: parsed.data.email ?? "",
        source: parsed.data.source,
        courseId: course?.id,
        // Куратор, который завёл заявку, сразу становится ответственным
        assigneeId: can(access.user.role, "leads.view_all") ? null : access.user.id,
        ...(parsed.data.comment && { comments: { create: { authorId: access.user.id, text: parsed.data.comment } } }),
      },
    });
    await logAction({
      userId: access.user.id,
      action: "lead.created",
      entity: "lead",
      entityId: lead.id,
      details: { name: lead.name, source: lead.source },
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/leads");
    return { ok: true, message: "Заявка добавлена" };
  } catch (error) {
    return unexpectedError("leads.create", error);
  }
}

/** Найти заявку с учётом прав: куратору — только свою. */
async function findLead(user: { id: string; role: string }, leadId: string) {
  return db.lead.findFirst({ where: { id: leadId, ...leadScope(user) } });
}

const statusSchema = z.object({ leadId: z.string().min(1), status: z.enum(LEAD_STATUSES) });

export async function changeLeadStatus(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("leads.view");
  if (!access.ok) return access;
  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  const lead = await findLead(access.user, parsed.data.leadId);
  if (!lead) return { ok: false, error: "Заявка не найдена" };
  if (lead.status === parsed.data.status) return { ok: true };

  try {
    await db.lead.update({ where: { id: lead.id }, data: { status: parsed.data.status } });
    // Журнал действий — это и есть история заявки
    await logAction({
      userId: access.user.id,
      action: "lead.status_changed",
      entity: "lead",
      entityId: lead.id,
      details: { from: leadStatusLabel(lead.status), to: leadStatusLabel(parsed.data.status) },
      ipAddress: await getRequestIp(),
    });
    revalidatePath(`/leads/${lead.id}`);
    revalidatePath("/leads");
    return { ok: true, message: "Статус изменён" };
  } catch (error) {
    return unexpectedError("leads.status", error);
  }
}

const assignSchema = z.object({ leadId: z.string().min(1), assigneeId: z.string().default("") });

/** Назначить куратора — только эксперт. */
export async function assignLead(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("leads.view_all");
  if (!access.ok) return access;
  const parsed = assignSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { leadId, assigneeId } = parsed.data;

  const lead = await db.lead.findUnique({ where: { id: leadId } });
  if (!lead) return { ok: false, error: "Заявка не найдена" };
  const assignee = assigneeId
    ? await db.user.findFirst({ where: { id: assigneeId, role: { in: ["admin", "manager"] }, banned: false }, select: { id: true, name: true } })
    : null;
  if (assigneeId && !assignee) return { ok: false, error: "Куратор не найден" };

  try {
    await db.lead.update({ where: { id: lead.id }, data: { assigneeId: assignee?.id ?? null } });
    await logAction({
      userId: access.user.id,
      action: "lead.assigned",
      entity: "lead",
      entityId: lead.id,
      details: { to: assignee?.name ?? "никто" },
      ipAddress: await getRequestIp(),
    });
    revalidatePath(`/leads/${lead.id}`);
    revalidatePath("/leads");
    // Модуль автоматизации, урок 2: куратору приходит его новая заявка в бот школы
    if (assignee && assignee.id !== access.user.id) {
      await notifyTelegram(`Вам назначена заявка: ${lead.name}\nОткрыть: ${siteUrl(`/leads/${lead.id}`)}`, { onlyUserIds: [assignee.id], buttons: [[{ text: "Подготовить ответ", callback_data: `lead:reply:${lead.id}` }]] });
    }
    return { ok: true, message: assignee ? `Ответственный: ${assignee.name}` : "Ответственный снят" };
  } catch (error) {
    return unexpectedError("leads.assign", error);
  }
}

const commentSchema = z.object({
  leadId: z.string().min(1),
  text: z.string().trim().min(1, "Напишите комментарий").max(1000),
});

export async function addLeadComment(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("leads.view");
  if (!access.ok) return access;
  const parsed = commentSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  const lead = await findLead(access.user, parsed.data.leadId);
  if (!lead) return { ok: false, error: "Заявка не найдена" };

  try {
    await db.leadComment.create({ data: { leadId: lead.id, authorId: access.user.id, text: parsed.data.text } });
    await logAction({ userId: access.user.id, action: "lead.commented", entity: "lead", entityId: lead.id, ipAddress: await getRequestIp() });
    revalidatePath(`/leads/${lead.id}`);
    return { ok: true, message: "Комментарий добавлен" };
  } catch (error) {
    return unexpectedError("leads.comment", error);
  }
}

// ─── Загрузка из Excel (CSV) ────────────────────────────────────────────

const importSchema = z.object({ text: z.string().max(5_000_000, "Файл слишком большой (до 5 МБ)") });

type ImportSummary = { total: number; added: number; duplicates: number; errors: string[]; preview: { name: string; phone: string; status: string }[] };

async function analyse(text: string): Promise<{ summary: ImportSummary; toAdd: ReturnType<typeof rowsToLeads>["leads"] }> {
  const { leads, errors } = rowsToLeads(parseCsv(text));
  // Дубли: такой телефон уже есть в базе или повторяется в самом файле
  const existing = new Set(
    (await db.lead.findMany({ where: { phone: { in: leads.map((l) => l.phone) } }, select: { phone: true } })).map((l) => l.phone),
  );
  const seen = new Set<string>();
  const toAdd = leads.filter((l) => {
    if (existing.has(l.phone) || seen.has(l.phone)) return false;
    seen.add(l.phone);
    return true;
  });
  return {
    toAdd,
    summary: {
      total: leads.length,
      added: toAdd.length,
      duplicates: leads.length - toAdd.length,
      errors: errors.slice(0, 20),
      preview: toAdd.slice(0, 5).map((l) => ({ name: l.name, phone: l.phone, status: leadStatusLabel(l.status) })),
    },
  };
}

/** Шаг 1: показать, что загрузится, ничего не меняя. */
export async function previewImport(input: unknown): Promise<ActionResult<ImportSummary>> {
  const access = await checkPermission("leads.import");
  if (!access.ok) return access;
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  try {
    const { summary } = await analyse(parsed.data.text);
    return { ok: true, data: summary };
  } catch (error) {
    return unexpectedError("leads.preview", error);
  }
}

/** Шаг 2: загрузить. Дубли пропускаются, поэтому повторная загрузка того же файла ничего не испортит. */
export async function runImport(input: unknown): Promise<ActionResult<ImportSummary>> {
  const access = await checkPermission("leads.import");
  if (!access.ok) return access;
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);

  try {
    const { summary, toAdd } = await analyse(parsed.data.text);
    await db.$transaction(
      toAdd.map((l) =>
        db.lead.create({
          data: {
            name: l.name,
            phone: l.phone,
            email: l.email,
            source: l.source,
            status: l.status,
            ...(l.comment && { comments: { create: { authorId: access.user.id, text: l.comment } } }),
          },
        }),
      ),
    );
    await logAction({
      userId: access.user.id,
      action: "lead.imported",
      entity: "lead",
      details: { added: summary.added, duplicates: summary.duplicates, errors: summary.errors.length },
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/leads");
    return { ok: true, data: summary, message: `Загружено заявок: ${summary.added}` };
  } catch (error) {
    return unexpectedError("leads.import", error);
  }
}
