import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { EmptyState, Pagination } from "@/components/data-table";
import { NativeSelect } from "@/components/ui/native-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Prisma } from "@/generated/prisma/client";
import { CATALOG_SORTS, COURSE_FORMAT_LABELS, parseCatalogFilters } from "@/lib/catalog";
import { PAGE_SIZE } from "@/lib/config";
import { db } from "@/lib/db";
import { getTableParams } from "@/lib/table-params";
import { CourseCard } from "./course-card";

// Каталог курсов (урок 9): открыт без входа. Поиск, фильтры и сортировка живут в адресе страницы —
// ссылкой с фильтрами можно поделиться. Показываем только опубликованные курсы.

export const metadata: Metadata = { title: "Каталог курсов" };

const ORDER_BY: Record<string, Prisma.CourseOrderByWithRelationInput[]> = {
  new: [{ createdAt: "desc" }],
  cheap: [{ price: "asc" }, { title: "asc" }],
  expensive: [{ price: "desc" }, { title: "asc" }],
  popular: [{ orders: { _count: "desc" } }, { title: "asc" }],
};

export default async function CatalogPage({ searchParams }: PageProps<"/catalog">) {
  const params = await searchParams;
  const f = parseCatalogFilters(params);
  const { page, skip, take } = getTableParams(params, ["new"] as const, "new");

  const where: Prisma.CourseWhereInput = {
    published: true,
    ...(f.q && {
      OR: [
        { title: { contains: f.q, mode: "insensitive" } },
        { description: { contains: f.q, mode: "insensitive" } },
      ],
    }),
    ...(f.direction && { directionId: f.direction }),
    ...(f.format && { format: f.format }),
    ...((f.min !== undefined || f.max !== undefined) && { price: { gte: f.min, lte: f.max } }),
  };

  const [courses, total, directions] = await Promise.all([
    db.course.findMany({
      where,
      orderBy: ORDER_BY[f.sort],
      skip,
      take,
      include: { direction: { select: { title: true } } },
    }),
    db.course.count({ where }),
    db.direction.findMany({ orderBy: { position: "asc" }, select: { id: true, title: true } }),
  ]);
  const filtered = Boolean(f.q || f.direction || f.format || f.min !== undefined || f.max !== undefined);

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Курсы</h1>
        <p className="text-muted-foreground">Выберите направление, формат и бюджет</p>
      </div>

      {/* Обычная форма GET: фильтры попадают в адрес страницы */}
      <form className="grid gap-3 rounded-lg border bg-background p-4 sm:grid-cols-2 lg:grid-cols-6" role="search">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
          <Input name="q" defaultValue={f.q} placeholder="Поиск по названию и описанию" className="pl-8" aria-label="Поиск" />
        </div>
        <NativeSelect name="direction" defaultValue={f.direction ?? ""} aria-label="Направление">
          <option value="">Все направления</option>
          {directions.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="format" defaultValue={f.format ?? ""} aria-label="Формат">
          <option value="">Любой формат</option>
          {Object.entries(COURSE_FORMAT_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
        <div className="flex gap-2">
          <Input name="min" type="number" min={0} defaultValue={f.min} placeholder="Цена от" aria-label="Цена от" />
          <Input name="max" type="number" min={0} defaultValue={f.max} placeholder="до" aria-label="Цена до" />
        </div>
        <NativeSelect name="sort" defaultValue={f.sort} aria-label="Сортировка">
          {Object.entries(CATALOG_SORTS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-6">
          <Button type="submit">Показать</Button>
          {filtered && (
            <Link href="/catalog" className={buttonVariants({ variant: "ghost" })}>
              Сбросить
            </Link>
          )}
        </div>
      </form>

      {courses.length === 0 ? (
        <EmptyState
          title="Ничего не нашлось"
          description={filtered ? "Попробуйте убрать часть фильтров" : "Курсы скоро появятся"}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => (
            <CourseCard
              key={c.id}
              course={{
                id: c.id,
                title: c.title,
                description: c.description,
                price: Number(c.price),
                durationWeeks: c.durationWeeks,
                format: c.format,
                hasCover: Boolean(c.coverFileId),
                direction: c.direction?.title ?? null,
              }}
            />
          ))}
        </div>
      )}
      {total > PAGE_SIZE && <Pagination pathname="/catalog" params={params} page={page} total={total} />}
    </div>
  );
}
