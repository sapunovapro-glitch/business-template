import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { getParam } from "@/lib/table-params";
import { RequestForm } from "./request-form";

// Публичная страница «Оставить заявку» (урок 7). Ссылку можно ставить на сайт, в соцсети и рассылки.

export const metadata: Metadata = { title: "Оставить заявку" };

export default async function RequestPage({ searchParams }: PageProps<"/request">) {
  const params = await searchParams;
  const courses = await db.course.findMany({ where: { published: true }, orderBy: { title: "asc" }, select: { id: true, title: true } });
  const courseId = getParam(params, "course");

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle>Оставить заявку на обучение</CardTitle>
        <CardDescription>Ответим и поможем выбрать курс</CardDescription>
      </CardHeader>
      <CardContent>
        <RequestForm courses={courses} courseId={courses.some((c) => c.id === courseId) ? courseId : undefined} />
      </CardContent>
    </Card>
  );
}
