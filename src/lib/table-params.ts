import { PAGE_SIZE } from "@/lib/config";

// Разбор параметров таблицы из адресной строки: ?q=поиск&sort=name&dir=asc&page=2
// Так фильтры сохраняются при обновлении страницы и ими можно делиться ссылкой.

export type SearchParams = Record<string, string | string[] | undefined>;

export function getParam(params: SearchParams, key: string): string | undefined {
  const value = params[key];
  const single = Array.isArray(value) ? value[0] : value;
  return single?.trim() || undefined;
}

export function getTableParams<TSort extends string>(
  params: SearchParams,
  allowedSort: readonly TSort[],
  defaultSort: TSort,
) {
  const q = getParam(params, "q")?.slice(0, 100);
  const sortParam = getParam(params, "sort");
  const sort = (allowedSort as readonly string[]).includes(sortParam ?? "") ? (sortParam as TSort) : defaultSort;
  const dir: "asc" | "desc" = getParam(params, "dir") === "asc" ? "asc" : "desc";
  const page = Math.max(1, Number.parseInt(getParam(params, "page") ?? "1", 10) || 1);
  return { q, sort, dir, page, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE };
}

/** Собирает ссылку с изменёнными параметрами, сохраняя остальные */
export function buildHref(pathname: string, params: SearchParams, changes: Record<string, string | null>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const single = Array.isArray(value) ? value[0] : value;
    if (single) sp.set(key, single);
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === "") sp.delete(key);
    else sp.set(key, value);
  }
  const qs = sp.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}
