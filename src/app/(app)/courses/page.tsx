import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, ListOrdered } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Prisma } from "@/generated/prisma/client";
import { PageHeader } from "@/components/page-header";
import { EmptyState, Pagination, SortableHead, TableToolbar } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { formatDate, formatMoney } from "@/lib/format";
import { can } from "@/lib/roles";
import { requirePermission } from "@/lib/session";
import { getParam, getTableParams } from "@/lib/table-params";
import { CoverButton, DirectionsDialog, ImportCoursesDialog } from "./catalog-tools";
import { CourseFormDialog } from "./course-form-dialog";
import { DeleteCourseButton } from "./delete-course-button";

// Раздел «Курсы»: список курсов онлайн-школы.
// Видят эксперт и кураторы, добавлять и менять может только эксперт.

export const metadata: Metadata = { title: "Курсы" };

const SORT_COLUMNS = ["title", "price", "createdAt"] as const;

export default async function CoursesPage({ searchParams }: PageProps<"/courses">) {
  const user = await requirePermission("courses.view");
  const canManage = can(user.role, "courses.manage");
  const params = await searchParams;
  const { q, sort, dir, page, skip, take } = getTableParams(params, SORT_COLUMNS, "createdAt");
  const statusFilter = getParam(params, "status");

  const where: Prisma.CourseWhereInput = {
    ...(q && {
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ],
    }),
    ...(statusFilter === "published" && { published: true }),
    ...(statusFilter === "hidden" && { published: false }),
  };

  const [courses, total, directions] = await Promise.all([
    db.course.findMany({ where, orderBy: { [sort]: dir }, skip, take, include: { direction: { select: { title: true } } } }),
    db.course.count({ where }),
    db.direction.findMany({ orderBy: { position: "asc" }, include: { _count: { select: { courses: true } } } }),
  ]);
  const directionOptions = directions.map((d) => ({ id: d.id, title: d.title }));

  const pathname = "/courses";

  return (
    <>
      <PageHeader
        title="Курсы"
        description="Курсы онлайн-школы: названия, цены и длительность"
        actions={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" render={<Link href="/catalog" target="_blank" />}>
                <ExternalLink />
                Каталог
              </Button>
              <DirectionsDialog directions={directions.map((d) => ({ id: d.id, title: d.title, count: d._count.courses }))} />
              <ImportCoursesDialog />
              <CourseFormDialog directions={directionOptions} />
            </div>
          ) : undefined
        }
      />
      <TableToolbar pathname={pathname} q={q} placeholder="Название или описание">
        <NativeSelect name="status" defaultValue={statusFilter ?? ""} className="sm:w-44" aria-label="Статус">
          <option value="">Все курсы</option>
          <option value="published">Видны ученикам</option>
          <option value="hidden">Скрытые</option>
        </NativeSelect>
      </TableToolbar>

      {courses.length === 0 ? (
        <EmptyState
          title={q || statusFilter ? "Ничего не нашли" : "Курсов пока нет"}
          description={q || statusFilter ? "Измените условия поиска" : "Добавьте первый курс"}
        />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableHead pathname={pathname} params={params} column="title" current={sort} dir={dir} className="pl-4">
                    Название
                  </SortableHead>
                  <SortableHead pathname={pathname} params={params} column="price" current={sort} dir={dir}>
                    Цена
                  </SortableHead>
                  <TableHead>Длительность</TableHead>
                  <TableHead>Статус</TableHead>
                  <SortableHead pathname={pathname} params={params} column="createdAt" current={sort} dir={dir}>
                    Добавлен
                  </SortableHead>
                  {canManage && <TableHead className="w-52" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {courses.map((course) => (
                  <TableRow key={course.id}>
                    <TableCell className="pl-4">
                      <div className="font-medium">{course.title}</div>
                      {course.direction && <div className="text-xs text-muted-foreground">{course.direction.title}</div>}
                      {course.description && (
                        <div className="line-clamp-1 max-w-md text-sm text-muted-foreground">{course.description}</div>
                      )}
                    </TableCell>
                    <TableCell>{formatMoney(course.price.toNumber())}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {course.durationWeeks ? `${course.durationWeeks} нед.` : "—"}
                    </TableCell>
                    <TableCell>
                      {course.published ? (
                        <Badge variant="outline">Виден ученикам</Badge>
                      ) : (
                        <Badge variant="secondary">Скрыт</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{formatDate(course.createdAt)}</TableCell>
                    {canManage && (
                      <TableCell className="pr-4 text-right whitespace-nowrap">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Уроки курса «${course.title}»`}
                          render={<Link href={`/courses/${course.id}/lessons`} />}
                        >
                          <ListOrdered />
                          Уроки
                        </Button>
                        <CoverButton courseId={course.id} hasCover={Boolean(course.coverFileId)} />
                        <CourseFormDialog
                          directions={directionOptions}
                          course={{
                            id: course.id,
                            title: course.title,
                            description: course.description,
                            price: course.price.toFixed(2),
                            durationWeeks: course.durationWeeks,
                            paymentLink: course.paymentLink,
                            directionId: course.directionId,
                            format: course.format,
                            published: course.published,
                          }}
                        />
                        <DeleteCourseButton id={course.id} title={course.title} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      <Pagination pathname={pathname} params={params} page={page} total={total} />
    </>
  );
}
