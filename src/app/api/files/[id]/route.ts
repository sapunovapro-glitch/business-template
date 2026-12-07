import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canAccessFile, safeFileName } from "@/lib/files";
import { canDownloadAsMaterial } from "@/lib/learning";
import { getCurrentUser } from "@/lib/session";
import { readStoredFile } from "@/lib/storage";

// Скачивание файла: GET /api/files/<id>
// Проверяем права при каждом скачивании — ссылку нельзя просто переслать другому.

export async function GET(_request: Request, { params }: RouteContext<"/api/files/[id]">) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Нужно войти в систему" }, { status: 401 });

  const { id } = await params;
  const file = await db.fileUpload.findUnique({ where: { id } });

  // На чужой файл отвечаем так же, как на несуществующий — не подсказываем, что он есть.
  // Материалы уроков (урок 6) может скачать тот, кто оплатил курс
  if (!file || !(canAccessFile(user, file) || (await canDownloadAsMaterial(user, file.id)))) {
    return NextResponse.json({ error: "Файл не найден" }, { status: 404 });
  }

  try {
    const data = await readStoredFile(file.storageKey);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(data.length),
        // attachment — файл скачивается, а не открывается в браузере (защита от вредоносных файлов)
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(safeFileName(file.name))}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[files.download]", error);
    return NextResponse.json({ error: "Файл недоступен" }, { status: 404 });
  }
}
