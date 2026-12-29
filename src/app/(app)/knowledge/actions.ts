"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { KNOWLEDGE_KINDS } from "@/lib/knowledge";
import { checkPermission } from "@/lib/session";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// База знаний для ИИ (модуль автоматизации, урок 3). Меняет только эксперт.

const entrySchema = z.object({
  id: z.string().max(50).optional().or(z.literal("")),
  kind: z.enum(Object.keys(KNOWLEDGE_KINDS) as [keyof typeof KNOWLEDGE_KINDS, ...(keyof typeof KNOWLEDGE_KINDS)[]], "Выберите тип"),
  title: z.string().trim().min(1, "Напишите, о чём это").max(150),
  content: z.string().trim().min(1, "Напишите текст").max(3000, "Не длиннее 3000 символов"),
});

export async function saveKnowledgeEntry(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("knowledge.manage");
  if (!access.ok) return access;
  const parsed = entrySchema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  const { id, ...data } = parsed.data;
  try {
    if (id) {
      const updated = await db.knowledgeEntry.updateMany({ where: { id }, data });
      if (updated.count === 0) return { ok: false, error: "Запись не найдена" };
      await logAction({ userId: access.user.id, action: "knowledge.updated", entity: "knowledge", entityId: id, details: { title: data.title } });
    } else {
      const entry = await db.knowledgeEntry.create({ data });
      await logAction({ userId: access.user.id, action: "knowledge.created", entity: "knowledge", entityId: entry.id, details: { title: data.title } });
    }
    revalidatePath("/knowledge");
    return { ok: true, message: "Сохранено — ИИ уже знает об этом" };
  } catch (error) {
    return unexpectedError("knowledge.save", error);
  }
}

export async function deleteKnowledgeEntry(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("knowledge.manage");
  if (!access.ok) return access;
  const parsed = z.object({ id: z.string().min(1).max(50) }).safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  try {
    const entry = await db.knowledgeEntry.findUnique({ where: { id: parsed.data.id } });
    if (!entry) return { ok: false, error: "Запись не найдена" };
    await db.knowledgeEntry.delete({ where: { id: entry.id } });
    await logAction({ userId: access.user.id, action: "knowledge.deleted", entity: "knowledge", entityId: entry.id, details: { title: entry.title } });
    revalidatePath("/knowledge");
    return { ok: true, message: "Удалено" };
  } catch (error) {
    return unexpectedError("knowledge.delete", error);
  }
}
