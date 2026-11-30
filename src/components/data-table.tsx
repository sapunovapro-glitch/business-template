import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableHead } from "@/components/ui/table";
import { PAGE_SIZE } from "@/lib/config";
import { formatNumber } from "@/lib/format";
import { buildHref, type SearchParams } from "@/lib/table-params";

// Готовые кусочки для таблиц: панель поиска, сортируемый заголовок, страницы.
// Всё работает через адресную строку, без лишнего JavaScript.
// Пример использования — src/app/(app)/users/page.tsx

/** Панель над таблицей: поиск + дополнительные фильтры (передайте их в children) */
export function TableToolbar({
  pathname,
  q,
  placeholder = "Поиск…",
  children,
}: {
  pathname: string;
  q?: string;
  placeholder?: string;
  children?: React.ReactNode;
}) {
  return (
    <form action={pathname} className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <div className="relative sm:max-w-xs sm:flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input name="q" defaultValue={q} placeholder={placeholder} className="pl-8" />
      </div>
      {children}
      <Button type="submit" variant="outline">
        Найти
      </Button>
    </form>
  );
}

/** Заголовок колонки, по которому можно сортировать */
export function SortableHead({
  pathname,
  params,
  column,
  current,
  dir,
  children,
  className,
}: {
  pathname: string;
  params: SearchParams;
  column: string;
  current: string;
  dir: "asc" | "desc";
  children: React.ReactNode;
  className?: string;
}) {
  const active = current === column;
  const nextDir = active && dir === "desc" ? "asc" : "desc";
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead className={className}>
      <Link
        href={buildHref(pathname, params, { sort: column, dir: nextDir, page: null })}
        className="inline-flex items-center gap-1 hover:text-foreground"
      >
        {children}
        <Icon className={active ? "size-3.5" : "size-3.5 opacity-40"} />
      </Link>
    </TableHead>
  );
}

/** Переключение страниц под таблицей */
export function Pagination({
  pathname,
  params,
  page,
  total,
}: {
  pathname: string;
  params: SearchParams;
  page: number;
  total: number;
}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const linkClass = buttonVariants({ variant: "outline", size: "sm" });
  return (
    <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>Всего: {formatNumber(total)}</span>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          {page > 1 ? (
            <Link className={linkClass} href={buildHref(pathname, params, { page: String(page - 1) })}>
              <ChevronLeft /> Назад
            </Link>
          ) : null}
          <span>
            {page} из {pages}
          </span>
          {page < pages ? (
            <Link className={linkClass} href={buildHref(pathname, params, { page: String(page + 1) })}>
              Вперёд <ChevronRight />
            </Link>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Сообщение, когда в таблице ничего нет */
export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed p-10 text-center">
      <p className="font-medium">{title}</p>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}
