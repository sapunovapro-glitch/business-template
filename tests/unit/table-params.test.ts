import { describe, expect, it } from "vitest";
import { buildHref, getTableParams } from "@/lib/table-params";

describe("параметры таблицы", () => {
  const sortable = ["name", "createdAt"] as const;

  it("берёт значения по умолчанию", () => {
    expect(getTableParams({}, sortable, "createdAt")).toMatchObject({ sort: "createdAt", dir: "desc", page: 1, skip: 0 });
  });

  it("не даёт сортировать по произвольному полю", () => {
    expect(getTableParams({ sort: "password" }, sortable, "createdAt").sort).toBe("createdAt");
  });

  it("исправляет некорректный номер страницы", () => {
    expect(getTableParams({ page: "-5" }, sortable, "name").page).toBe(1);
    expect(getTableParams({ page: "abc" }, sortable, "name").page).toBe(1);
  });

  it("собирает ссылку, сохраняя фильтры", () => {
    expect(buildHref("/users", { q: "иван", page: "3" }, { page: null, sort: "name" })).toBe(
      "/users?q=%D0%B8%D0%B2%D0%B0%D0%BD&sort=name",
    );
  });
});
