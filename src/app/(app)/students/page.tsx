import type { Metadata } from "next";
import type { Prisma } from "@/generated/prisma/client";
import { PageHeader } from "@/components/page-header";
import { EmptyState, Pagination, SortableHead, TableToolbar } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { requirePermission } from "@/lib/session";
import { getTableParams } from "@/lib/table-params";

// Раздел «Ученики» (урок 3): все ученики школы.
// Видят эксперт и кураторы. Только просмотр — менять роли и блокировать может эксперт в разделе «Пользователи».

export const metadata: Metadata = { title: "Ученики" };

const SORT_COLUMNS = ["name", "email", "createdAt"] as const;

export default async function StudentsPage({ searchParams }: PageProps<"/students">) {
  await requirePermission("students.view");
  const params = await searchParams;
  const { q, sort, dir, page, skip, take } = getTableParams(params, SORT_COLUMNS, "createdAt");

  const where: Prisma.UserWhereInput = {
    role: "client",
    ...(q && {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
      ],
    }),
  };

  const [students, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { [sort]: dir },
      skip,
      take,
      select: { id: true, name: true, email: true, banned: true, createdAt: true },
    }),
    db.user.count({ where }),
  ]);

  const pathname = "/students";

  return (
    <>
      <PageHeader title="Ученики" description="Все, кто зарегистрировался в школе" />
      <TableToolbar pathname={pathname} q={q} placeholder="Имя или почта" />

      {students.length === 0 ? (
        <EmptyState
          title={q ? "Никого не нашли" : "Учеников пока нет"}
          description={q ? "Измените условия поиска" : "Ученики появятся здесь после регистрации"}
        />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableHead pathname={pathname} params={params} column="name" current={sort} dir={dir} className="pl-4">
                    Имя
                  </SortableHead>
                  <SortableHead pathname={pathname} params={params} column="email" current={sort} dir={dir}>
                    Почта
                  </SortableHead>
                  <TableHead>Статус</TableHead>
                  <SortableHead pathname={pathname} params={params} column="createdAt" current={sort} dir={dir}>
                    Зарегистрирован
                  </SortableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {students.map((student) => (
                  <TableRow key={student.id}>
                    <TableCell className="pl-4 font-medium">{student.name}</TableCell>
                    <TableCell className="text-muted-foreground">{student.email}</TableCell>
                    <TableCell>
                      {student.banned ? (
                        <Badge variant="destructive">Заблокирован</Badge>
                      ) : (
                        <Badge variant="outline">Активен</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{formatDate(student.createdAt)}</TableCell>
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
