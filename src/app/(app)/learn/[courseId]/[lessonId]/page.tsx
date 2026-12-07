import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { hasCourseAccess } from "@/lib/learning";
import { requirePermission } from "@/lib/session";
import { embeddableVideoUrl } from "@/lib/video";
import { LessonDoneButton } from "./lesson-done-button";

// Урок (урок 6). Без оплаты курса урок «не найден» — даже по прямой ссылке.

export const metadata: Metadata = { title: "Урок" };

export default async function LessonPage({ params }: PageProps<"/learn/[courseId]/[lessonId]">) {
  const user = await requirePermission("learn.view");
  const { courseId, lessonId } = await params;
  if (!(await hasCourseAccess(user, courseId))) notFound();

  const lesson = await db.lesson.findFirst({
    where: { id: lessonId, courseId, published: true },
    include: {
      course: { select: { title: true } },
      materials: { include: { file: { select: { id: true, name: true } } } },
    },
  });
  if (!lesson) notFound();

  const [siblings, progress] = await Promise.all([
    db.lesson.findMany({
      where: { courseId, published: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    }),
    db.lessonProgress.findUnique({ where: { userId_lessonId: { userId: user.id, lessonId } } }),
  ]);
  const index = siblings.findIndex((s) => s.id === lesson.id);
  const prev = siblings[index - 1];
  const next = siblings[index + 1];
  // Ещё раз проверяем ссылку на видео перед показом
  const video = lesson.videoUrl ? embeddableVideoUrl(lesson.videoUrl) : null;

  return (
    <>
      <Button variant="ghost" size="sm" className="self-start" render={<Link href={`/learn/${courseId}`} />}>
        <ArrowLeft />
        {lesson.course.title}
      </Button>
      <h1 className="text-2xl font-semibold">
        <span className="text-muted-foreground tabular-nums">{index + 1}. </span>
        {lesson.title}
      </h1>

      {video && (
        <div className="aspect-video w-full max-w-4xl overflow-hidden rounded-xl border bg-black">
          <iframe
            src={video}
            title={lesson.title}
            className="size-full"
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      )}

      {lesson.content && (
        // Текст урока выводим как обычный текст по абзацам — без HTML, это безопасно
        <div className="grid max-w-3xl gap-3 leading-relaxed">
          {lesson.content.split(/\n{2,}/).map((paragraph, i) => (
            <p key={i} className="whitespace-pre-line">
              {paragraph}
            </p>
          ))}
        </div>
      )}

      {lesson.materials.length > 0 && (
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>Материалы урока</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {lesson.materials.map((m) => (
              <Button key={m.id} variant="outline" size="sm" render={<a href={`/api/files/${m.file.id}`} />}>
                <Download />
                {m.file.name}
              </Button>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="flex max-w-3xl flex-wrap items-center justify-between gap-2 border-t pt-4">
        <LessonDoneButton lessonId={lesson.id} done={Boolean(progress)} />
        <div className="flex gap-2">
          {prev && (
            <Button variant="outline" render={<Link href={`/learn/${courseId}/${prev.id}`} />}>
              <ArrowLeft />
              Предыдущий
            </Button>
          )}
          {next && (
            <Button render={<Link href={`/learn/${courseId}/${next.id}`} />}>
              Следующий
              <ArrowRight />
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
