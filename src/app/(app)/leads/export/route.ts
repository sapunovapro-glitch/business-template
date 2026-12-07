import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { leadScope } from "@/lib/lead-access";
import { csvCell, formatPhone, LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS, leadSourceLabel, leadStatusLabel } from "@/lib/leads";
import { can } from "@/lib/roles";
import { getCurrentUser } from "@/lib/session";

// Выгрузка заявок в Excel (CSV) с теми же фильтрами, что на странице. Куратор выгружает только свои.

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "leads.view")) return new Response("Не найдено", { status: 404 });

  const params = new URL(request.url).searchParams;
  const status = params.get("status");
  const source = params.get("source");
  const q = params.get("q")?.trim().slice(0, 100);

  const where: Prisma.LeadWhereInput = {
    ...leadScope(user),
    ...(q && { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] }),
    ...(status && status in LEAD_STATUS_LABELS && { status }),
    ...(source && source in LEAD_SOURCE_LABELS && { source }),
  };
  const leads = await db.lead.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 10_000,
    include: { assignee: { select: { name: true } }, course: { select: { title: true } } },
  });

  const header = ["Имя", "Телефон", "Почта", "Источник", "Статус", "Курс", "Ответственный", "Пришла"];
  const lines = [
    header.map(csvCell).join(";"),
    ...leads.map((l) =>
      [
        l.name,
        formatPhone(l.phone),
        l.email,
        leadSourceLabel(l.source),
        leadStatusLabel(l.status),
        l.course?.title ?? "",
        l.assignee?.name ?? "",
        formatDateTime(l.createdAt),
      ]
        .map(csvCell)
        .join(";"),
    ),
  ];
  // BOM и «;» — чтобы русский Excel сразу открыл файл правильно
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
