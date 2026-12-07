import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, Circle, Lock } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { hasCourseAccess } from "@/lib/learning";
import { requirePermission } from "@/lib/session";

// Страница курса (урок 6). Без оплаты виден только список уроков с замками.

export const metadata: Metadata = { title: "Курс" };

export default async function LearnCoursePage({ params }: PageProps<"/learn/[courseId]">) {
  const user = await requirePermission("learn.view");
  const { courseId } = await params;
  const access = await hasCourseAccess(user, courseId);

  const course = await db.course.findFirst({
    // Неоплаченный скрытый курс — «не найдено»
    where: { id: courseId, ...(access ? {} : { published: true }) },
    include: {
      lessons: { where: { published: true }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, title: true } },
    },
  });
  if (!course) notFound();

  const done = access
    ? new Set(
        (await db.lessonProgress.findMany({ where: { userId: user.id, lesson: { courseId } }, select: { lessonId: true } })).map(
          (d) => d.lessonId,
        ),
      )
    : new Set<string>();

  return (
    <>
      <Button variant="ghost" size="sm" className="self-start" render={<Link href="/learn" />}>
        <ArrowLeft />
        Мой кабинет
      </Button>
      <PageHeader title={course.title} description={course.description} />

      {!access && (
        <Alert>
          <Lock />
          <AlertTitle>Курс откроется после оплаты</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            Стоимость {formatMoney(course.price.toNumber())}.
            <Button size="sm" render={<Link href="/purchases" />}>
              Купить курс
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <Card className="py-2">
        <CardContent className="grid px-2">
          {course.lessons.length === 0 && <p className="p-2 text-sm text-muted-foreground">Уроки скоро появятся.</p>}
          {course.lessons.map((lesson, index) =>
            access ? (
              <Link
                key={lesson.id}
                href={`/learn/${course.id}/${lesson.id}`}
                className="flex items-center gap-3 rounded-md p-2 hover:bg-muted"
              >
                {done.has(lesson.id) ? (
                  <CheckCircle2 className="size-5 text-primary" aria-label="Пройден" />
                ) : (
                  <Circle className="size-5 text-muted-foreground" aria-label="Не пройден" />
                )}
                <span className="text-muted-foreground tabular-nums">{index + 1}.</span>
                {lesson.title}
              </Link>
            ) : (
              <div key={lesson.id} className="flex items-center gap-3 p-2 text-muted-foreground">
                <Lock className="size-5" aria-label="Закрыт" />
                <span className="tabular-nums">{index + 1}.</span>
                {lesson.title}
              </div>
            ),
          )}
        </CardContent>
      </Card>
    </>
  );
}
