"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { canAccessFile } from "@/lib/files";
import { getCurrentUser, getRequestIp } from "@/lib/session";
import { deleteStoredFile } from "@/lib/storage";
import { unexpectedError, type ActionResult } from "@/lib/action-result";

const deleteSchema = z.object({ fileId: z.string().min(1) });

export async function deleteFile(input: unknown): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Нужно войти в систему" };

  const parsed = deleteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Неверный запрос" };

  try {
    const file = await db.fileUpload.findUnique({ where: { id: parsed.data.fileId } });
    if (!file || !canAccessFile(user, file)) return { ok: false, error: "Файл не найден" };

    await db.fileUpload.delete({ where: { id: file.id } });
    await deleteStoredFile(file.storageKey);
    await logAction({
      userId: user.id,
      action: "file.deleted",
      entity: "file",
      entityId: file.id,
      details: { name: file.name },
      ipAddress: await getRequestIp(),
    });
    revalidatePath("/files");
    return { ok: true, message: "Файл удалён" };
  } catch (error) {
    return unexpectedError("files.delete", error);
  }
}
