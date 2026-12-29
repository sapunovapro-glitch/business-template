import { describe, expect, it } from "vitest";
import { can, isRole, PERMISSIONS, roleLabel, ROLES } from "@/lib/roles";

describe("права доступа", () => {
  it("владелец может управлять пользователями", () => {
    expect(can("admin", "users.manage")).toBe(true);
  });

  it("менеджер видит обзор, но не управляет пользователями и не видит журнал", () => {
    expect(can("manager", "dashboard.view")).toBe(true);
    expect(can("manager", "users.manage")).toBe(false);
    expect(can("manager", "audit.view")).toBe(false);
  });

  it("курсы видят владелец и менеджер, а меняет только владелец", () => {
    expect(can("admin", "courses.manage")).toBe(true);
    expect(can("manager", "courses.view")).toBe(true);
    expect(can("manager", "courses.manage")).toBe(false);
  });

  it("роли названы под онлайн-школу: эксперт, куратор, ученик", () => {
    expect(roleLabel("admin")).toBe("Эксперт");
    expect(roleLabel("manager")).toBe("Куратор");
    expect(roleLabel("client")).toBe("Ученик");
  });

  it("куратор видит учеников, но не управляет пользователями и курсами", () => {
    expect(can("manager", "students.view")).toBe(true);
    expect(can("manager", "users.manage")).toBe(false);
    expect(can("manager", "courses.manage")).toBe(false);
  });

  it("клиенту закрыты все служебные разделы — открыто только то, что для учеников", () => {
    // Права, которые нужны ученику. Добавляя новое право для учеников, впишите его сюда
    const forClients = ["purchases.view", "booking.create", "learn.view", "support.connect"];
    for (const permission of Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]) {
      expect(can("client", permission)).toBe(forClients.includes(permission));
    }
  });

  it("оплаты видит и отмечает только эксперт", () => {
    expect(can("admin", "payments.manage")).toBe(true);
    expect(can("manager", "payments.view")).toBe(false);
    expect(can("client", "payments.view")).toBe(false);
  });

  it("неизвестная или пустая роль не даёт никаких прав", () => {
    expect(can("superuser", "users.manage")).toBe(false);
    expect(can(undefined, "dashboard.view")).toBe(false);
    expect(can(null, "dashboard.view")).toBe(false);
  });

  it("в каждом праве указаны только существующие роли", () => {
    for (const roles of Object.values(PERMISSIONS)) {
      for (const role of roles) expect(ROLES).toContain(role);
    }
  });

  it("isRole распознаёт роли", () => {
    expect(isRole("client")).toBe(true);
    expect(isRole("root")).toBe(false);
    expect(isRole(42)).toBe(false);
  });
});
