import "server-only";
import { db } from "@/lib/db";

// Главные цифры школы за любой отрезок времени (урок 8 прошлого модуля, модуль автоматизации, урок 6).
// Один и тот же расчёт для дашборда и для утренней сводки — поэтому цифры всегда совпадают.

export type SchoolFigures = {
  revenue: number;
  payments: number;
  courseSales: number;
  newStudents: number;
  leads: number;
  leadsPaid: number;
};

export async function schoolFigures(from: Date, to: Date): Promise<SchoolFigures> {
  const paid = { status: "paid", paidAt: { gte: from, lt: to } };
  const [orders, courseSales, newStudents, leads, leadsPaid] = await Promise.all([
    db.order.aggregate({ where: paid, _sum: { amount: true }, _count: true }),
    db.order.count({ where: { ...paid, courseId: { not: null } } }),
    db.user.count({ where: { role: "client", createdAt: { gte: from, lt: to } } }),
    db.lead.count({ where: { createdAt: { gte: from, lt: to } } }),
    db.lead.count({ where: { createdAt: { gte: from, lt: to }, status: "paid" } }),
  ]);
  return {
    revenue: orders._sum.amount?.toNumber() ?? 0,
    payments: orders._count,
    courseSales,
    newStudents,
    leads,
    leadsPaid,
  };
}
