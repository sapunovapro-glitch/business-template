import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText, Video } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { AttachMaterialButton, DeleteLessonButton, LessonDialog, RemoveMaterialButton } from "./lesson-forms";

// Уроки курса для эксперта (урок 6): текст, видео со своего видеохостинга, материалы.

export const metadata: Metadata = { title: "Уроки курса" };

export default async function CourseLessonsPage({ params }: PageProps<"/courses/[courseId]/lessons">) {
  await requirePermission("lessons.manage");
  const { courseId } = await params;
  const course = await db.course.findUnique({
    where: { id: courseId },
    include: {
      lessons: {
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        include: { materials: { include: { file: { select: { id: true, name: true } } } } },
      },
    },
  });
  if (!course) notFound();
  const nextPosition = (course.lessons.at(-1)?.position ?? 0) + 1;

  return (
    <>
      <Button variant="ghost" size="sm" className="self-start" render={<Link href="/courses" />}>
        <ArrowLeft />
        Все курсы
      </Button>
      <PageHeader
        title={`Уроки: ${course.title}`}
        description="Ученики видят опубликованные уроки после оплаты курса"
        actions={<LessonDialog courseId={course.id} nextPosition={nextPosition} />}
      />

      {course.lessons.length === 0 ? (
        <EmptyState title="Уроков пока нет" description="Добавьте первый урок" />
      ) : (
        <div className="grid gap-3">
          {course.lessons.map((lesson) => (
            <Card key={lesson.id} className="py-4" data-testid="lesson-row">
              <CardContent className="grid gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground tabular-nums">{lesson.position}.</span>
                  <span className="font-medium">{lesson.title}</span>
                  {!lesson.published && <Badge variant="secondary">Скрыт</Badge>}
                  {lesson.videoUrl && (
                    <Badge variant="outline">
                      <Video />
                      Видео
                    </Badge>
                  )}
                  <div className="ml-auto flex items-center gap-1">
                    <AttachMaterialButton lessonId={lesson.id} />
                    <LessonDialog
                      courseId={course.id}
                      lesson={{
                        id: lesson.id,
                        title: lesson.title,
                        position: lesson.position,
                        content: lesson.content,
                        videoUrl: lesson.videoUrl,
                        published: lesson.published,
                      }}
                    />
                    <DeleteLessonButton lessonId={lesson.id} title={lesson.title} />
                  </div>
                </div>
                {lesson.materials.length > 0 && (
                  <ul className="flex flex-wrap gap-2">
                    {lesson.materials.map((m) => (
                      <li key={m.id} className="flex items-center gap-1 rounded-md border px-2 py-0.5 text-sm">
                        <FileText className="size-3.5" />
                        <a href={`/api/files/${m.file.id}`} className="hover:underline">
                          {m.file.name}
                        </a>
                        <RemoveMaterialButton materialId={m.id} />
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
