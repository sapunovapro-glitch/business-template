import { db } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";

// Обложка курса для каталога (урок 9): GET /api/covers/<курс>
// Открыта без входа — каталог видят все. Отдаём только картинки и только у опубликованных курсов.

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function GET(_request: Request, ctx: RouteContext<"/api/covers/[courseId]">) {
  const { courseId } = await ctx.params;
  const course = await db.course.findFirst({
    where: { id: courseId, published: true },
    select: { cover: { select: { storageKey: true, mimeType: true } } },
  });
  if (!course?.cover || !IMAGE_TYPES.has(course.cover.mimeType)) return new Response("Не найдено", { status: 404 });

  try {
    const data = await readStoredFile(course.cover.storageKey);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": course.cover.mimeType,
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Не найдено", { status: 404 });
  }
}
