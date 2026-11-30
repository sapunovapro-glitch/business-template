import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { checkUpload } from "@/lib/files";
import { getCurrentUser, getRequestIp } from "@/lib/session";
import { deleteStoredFile, saveFile } from "@/lib/storage";

// Загрузка файла: POST /api/files (поле формы "file")

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Нужно войти в систему" }, { status: 401 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Не удалось прочитать файл" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Выберите файл" }, { status: 400 });

  const check = checkUpload(file);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  let storageKey: string | undefined;
  try {
    storageKey = await saveFile(Buffer.from(await file.arrayBuffer()), check.extension);
    const record = await db.fileUpload.create({
      data: { name: file.name.slice(0, 255), mimeType: file.type, size: file.size, storageKey, ownerId: user.id },
      select: { id: true },
    });
    await logAction({
      userId: user.id,
      action: "file.uploaded",
      entity: "file",
      entityId: record.id,
      details: { name: file.name, size: file.size },
      ipAddress: await getRequestIp(),
    });
    return NextResponse.json({ id: record.id }, { status: 201 });
  } catch (error) {
    console.error("[files.upload]", error);
    // Если запись в базу не удалась — убираем файл с диска, чтобы не копить мусор
    if (storageKey) await deleteStoredFile(storageKey).catch(() => {});
    return NextResponse.json({ error: "Не удалось сохранить файл" }, { status: 500 });
  }
}
