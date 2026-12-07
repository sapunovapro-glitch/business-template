// Каталог курсов (урок 9): форматы, сортировка, разбор фильтров из адреса.
// Только вычисления — их легко проверить тестами.

export const COURSE_FORMATS = ["online", "recorded", "mentoring"] as const;
export type CourseFormat = (typeof COURSE_FORMATS)[number];

export const COURSE_FORMAT_LABELS: Record<CourseFormat, string> = {
  online: "Живые занятия",
  recorded: "В записи",
  mentoring: "С наставником",
};

export function courseFormatLabel(format: string): string {
  return COURSE_FORMAT_LABELS[format as CourseFormat] ?? format;
}

export const CATALOG_SORTS = {
  new: "Сначала новые",
  cheap: "Сначала дешёвые",
  expensive: "Сначала дорогие",
  popular: "Популярные",
} as const;
export type CatalogSort = keyof typeof CATALOG_SORTS;

type Params = Record<string, string | string[] | undefined>;

function one(params: Params, key: string): string | undefined {
  const value = params[key];
  const single = Array.isArray(value) ? value[0] : value;
  return single?.trim() || undefined;
}

function price(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? n : undefined;
}

/**
 * Фильтры каталога из адреса страницы: ?q=дизайн&direction=…&format=online&min=1000&max=20000&sort=cheap
 * Фильтры живут в адресе — ссылкой с фильтрами можно поделиться. Всё лишнее отбрасывается.
 */
export function parseCatalogFilters(params: Params) {
  const format = one(params, "format");
  const sort = one(params, "sort");
  let min = price(one(params, "min"));
  let max = price(one(params, "max"));
  if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
  return {
    q: one(params, "q")?.slice(0, 100),
    direction: one(params, "direction")?.slice(0, 50),
    format: format && (COURSE_FORMATS as readonly string[]).includes(format) ? (format as CourseFormat) : undefined,
    min,
    max,
    sort: (sort && sort in CATALOG_SORTS ? sort : "new") as CatalogSort,
  };
}
