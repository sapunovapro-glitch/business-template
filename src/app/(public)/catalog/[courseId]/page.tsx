import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { courseFormatLabel } from "@/lib/catalog";
import { db } from "@/lib/db";
import { formatMoney, plural } from "@/lib/format";

// Страница курса в каталоге (урок 9): описание, программа, цена и две кнопки —
// «Купить курс» (оплата из урока 4) и «Оставить заявку» (форма из урока 7).

async function getCourse(courseId: string) {
  return db.course.findFirst({
    where: { id: courseId, published: true },
    include: {
      direction: { select: { title: true } },
      // В программе — только названия опубликованных уроков, без содержимого
      lessons: { where: { published: true }, orderBy: { position: "asc" }, select: { id: true, title: true } },
    },
  });
}

export async function generateMetadata({ params }: PageProps<"/catalog/[courseId]">): Promise<Metadata> {
  const course = await getCourse((await params).courseId);
  return { title: course?.title ?? "Курс не найден" };
}

export default async function CatalogCoursePage({ params }: PageProps<"/catalog/[courseId]">) {
  const { courseId } = await params;
  const course = await getCourse(courseId);
  if (!course) notFound();
  const price = Number(course.price);

  return (
    <div className="grid gap-6">
      <Link href="/catalog" className="flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" /> Все курсы
      </Link>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="grid content-start gap-4">
          {course.coverFileId && (
            <div className="aspect-video overflow-hidden rounded-xl bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/covers/${course.id}`} alt="" className="size-full object-cover" />
            </div>
          )}
          <div className="flex flex-wrap gap-1">
            {course.direction && <Badge variant="secondary">{course.direction.title}</Badge>}
            <Badge variant="outline">{courseFormatLabel(course.format)}</Badge>
          </div>
          <h1 className="text-3xl font-semibold">{course.title}</h1>
          {/* Описание — обычным текстом по абзацам, без HTML */}
          {course.description?.split(/\n+/).map((p, i) => (
            <p key={i} className="text-muted-foreground">
              {p}
            </p>
          ))}

          {course.lessons.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Программа</CardTitle>
              </CardHeader>
              <CardContent>
                <ol className="grid list-decimal gap-1 pl-5" data-testid="catalog-program">
                  {course.lessons.map((l) => (
                    <li key={l.id}>{l.title}</li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          )}
        </div>

        <Card className="h-fit lg:sticky lg:top-6">
          <CardHeader>
            <CardTitle className="text-2xl">{price > 0 ? formatMoney(price) : "Бесплатно"}</CardTitle>
            <p className="text-sm text-muted-foreground">
              {course.durationWeeks ? `${course.durationWeeks} ${plural(course.durationWeeks, ["неделя", "недели", "недель"])} · ` : ""}
              {course.lessons.length} {plural(course.lessons.length, ["урок", "урока", "уроков"])}
            </p>
          </CardHeader>
          <CardContent className="grid gap-2">
            {/* Без входа откроется вход, после него — страница покупки */}
            <Link href="/purchases" className={buttonVariants({ size: "lg" })}>
              Купить курс
            </Link>
            <Link href={`/request?course=${course.id}`} className={buttonVariants({ variant: "outline", size: "lg" })}>
              Оставить заявку
            </Link>
            <p className="text-xs text-muted-foreground">Есть вопросы? Оставьте заявку — поможем выбрать.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
