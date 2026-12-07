import { describe, expect, it } from "vitest";
import { parseCatalogFilters } from "@/lib/catalog";

// Каталог (урок 9): фильтры из адреса страницы — только разрешённые значения.

describe("фильтры каталога", () => {
  it("разбирает поиск, формат, цену и сортировку", () => {
    expect(parseCatalogFilters({ q: " дизайн ", format: "recorded", min: "1 000", max: "20000", sort: "cheap" })).toEqual({
      q: "дизайн",
      direction: undefined,
      format: "recorded",
      min: 1000,
      max: 20000,
      sort: "cheap",
    });
  });

  it("незнакомые значения отбрасывает, сортировка по умолчанию — новые", () => {
    const f = parseCatalogFilters({ format: "hack", min: "-5", max: "abc", sort: "price; DROP TABLE" });
    expect(f.format).toBeUndefined();
    expect(f.min).toBeUndefined();
    expect(f.max).toBeUndefined();
    expect(f.sort).toBe("new");
  });

  it("если перепутали «от» и «до» — меняет местами", () => {
    const f = parseCatalogFilters({ min: "30000", max: "10000" });
    expect([f.min, f.max]).toEqual([10000, 30000]);
  });
});
