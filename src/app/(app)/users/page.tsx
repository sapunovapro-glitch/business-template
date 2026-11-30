import type { Metadata } from "next";
import type { Prisma } from "@/generated/prisma/client";
import { PageHeader } from "@/components/page-header";
import { EmptyState, Pagination, SortableHead, TableToolbar } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { ROLES, ROLE_LABELS, isRole, roleLabel } from "@/lib/roles";
import { requirePermission } from "@/lib/session";
import { getParam, getTableParams } from "@/lib/table-params";
import { CreateUserDialog } from "./create-user-dialog";
import { UserRowActions } from "./user-row-actions";

// ОБРАЗЕЦ РАЗДЕЛА. Новые разделы (клиенты, заказы, товары…) делайте по этому же шаблону:
// проверка прав → разбор фильтров из адреса → запрос к базе → таблица с поиском, сортировкой и страницами.

export const metadata: Metadata = { title: "Пользователи" };

const SORT_COLUMNS = ["name", "email", "role", "createdAt"] as const;

export default async function UsersPage({ searchParams }: PageProps<"/users">) {
  const currentUser = await requirePermission("users.view");
  const params = await searchParams;
  const { q, sort, dir, page, skip, take } = getTableParams(params, SORT_COLUMNS, "createdAt");
  const roleFilter = getParam(params, "role");
  const statusFilter = getParam(params, "status");

  const where: Prisma.UserWhereInput = {
    ...(q && {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
      ],
    }),
    ...(isRole(roleFilter) && { role: roleFilter }),
    ...(statusFilter === "active" && { banned: false }),
    ...(statusFilter === "banned" && { banned: true }),
  };

  const [users, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { [sort]: dir },
      skip,
      take,
      select: { id: true, name: true, email: true, role: true, banned: true, createdAt: true },
    }),
    db.user.count({ where }),
  ]);

  const pathname = "/users";

  return (
    <>
      <PageHeader
        title="Пользователи"
        description="Сотрудники и клиенты, у которых есть доступ к сервису"
        actions={<CreateUserDialog />}
      />
      <TableToolbar pathname={pathname} q={q} placeholder="Имя или почта">
        <NativeSelect name="role" defaultValue={roleFilter ?? ""} className="sm:w-40" aria-label="Роль">
          <option value="">Все роли</option>
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="status" defaultValue={statusFilter ?? ""} className="sm:w-40" aria-label="Статус">
          <option value="">Любой статус</option>
          <option value="active">Активные</option>
          <option value="banned">Заблокированные</option>
        </NativeSelect>
      </TableToolbar>

      {users.length === 0 ? (
        <EmptyState title="Никого не нашли" description="Измените условия поиска" />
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
                  <SortableHead pathname={pathname} params={params} column="role" current={sort} dir={dir}>
                    Роль
                  </SortableHead>
                  <TableHead>Статус</TableHead>
                  <SortableHead pathname={pathname} params={params} column="createdAt" current={sort} dir={dir}>
                    Добавлен
                  </SortableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="pl-4 font-medium">{user.name}</TableCell>
                    <TableCell className="text-muted-foreground">{user.email}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">{roleLabel(user.role)}</Badge>
                    </TableCell>
                    <TableCell>
                      {user.banned ? (
                        <Badge variant="destructive">Заблокирован</Badge>
                      ) : (
                        <Badge variant="outline">Активен</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{formatDate(user.createdAt)}</TableCell>
                    <TableCell className="pr-4 text-right">
                      {user.id !== currentUser.id && (
                        <UserRowActions userId={user.id} role={user.role} banned={user.banned} />
                      )}
                    </TableCell>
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
