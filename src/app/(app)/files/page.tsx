import type { Metadata } from "next";
import { Download } from "lucide-react";
import type { Prisma } from "@/generated/prisma/client";
import { PageHeader } from "@/components/page-header";
import { EmptyState, Pagination, SortableHead, TableToolbar } from "@/components/data-table";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { formatDateTime, formatFileSize } from "@/lib/format";
import { can } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { getParam, getTableParams } from "@/lib/table-params";
import { DeleteFileButton } from "./delete-file-button";
import { UploadButton } from "./upload-button";

export const metadata: Metadata = { title: "Файлы" };

const SORT_COLUMNS = ["name", "size", "createdAt"] as const;

export default async function FilesPage({ searchParams }: PageProps<"/files">) {
  const user = await requireUser();
  const params = await searchParams;
  const { q, sort, dir, page, skip, take } = getTableParams(params, SORT_COLUMNS, "createdAt");
  const canSeeAll = can(user.role, "files.view_all");
  const showAll = canSeeAll && getParam(params, "scope") === "all";

  // Обычный пользователь видит только свои файлы — это условие нельзя убирать
  const where: Prisma.FileUploadWhereInput = {
    ...(!showAll && { ownerId: user.id }),
    ...(q && { name: { contains: q, mode: "insensitive" } }),
  };

  const [files, total] = await Promise.all([
    db.fileUpload.findMany({
      where,
      orderBy: { [sort]: dir },
      skip,
      take,
      select: { id: true, name: true, size: true, createdAt: true, owner: { select: { name: true } } },
    }),
    db.fileUpload.count({ where }),
  ]);

  const pathname = "/files";

  return (
    <>
      <PageHeader title="Файлы" description="Документы и изображения" actions={<UploadButton />} />
      <TableToolbar pathname={pathname} q={q} placeholder="Название файла">
        {canSeeAll && (
          <NativeSelect name="scope" defaultValue={showAll ? "all" : ""} className="sm:w-44" aria-label="Чьи файлы">
            <option value="">Мои файлы</option>
            <option value="all">Все файлы</option>
          </NativeSelect>
        )}
      </TableToolbar>

      {files.length === 0 ? (
        <EmptyState title="Файлов пока нет" description="Нажмите «Загрузить файл», чтобы добавить первый" />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableHead pathname={pathname} params={params} column="name" current={sort} dir={dir} className="pl-4">
                    Название
                  </SortableHead>
                  {showAll && <TableHead>Владелец</TableHead>}
                  <SortableHead pathname={pathname} params={params} column="size" current={sort} dir={dir}>
                    Размер
                  </SortableHead>
                  <SortableHead pathname={pathname} params={params} column="createdAt" current={sort} dir={dir}>
                    Загружен
                  </SortableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {files.map((file) => (
                  <TableRow key={file.id}>
                    <TableCell className="max-w-xs truncate pl-4 font-medium">{file.name}</TableCell>
                    {showAll && <TableCell className="text-muted-foreground">{file.owner.name}</TableCell>}
                    <TableCell className="text-muted-foreground">{formatFileSize(file.size)}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDateTime(file.createdAt)}</TableCell>
                    <TableCell className="pr-4">
                      <div className="flex justify-end gap-1">
                        <a
                          href={`/api/files/${file.id}`}
                          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                          aria-label="Скачать"
                        >
                          <Download />
                        </a>
                        <DeleteFileButton fileId={file.id} fileName={file.name} />
                      </div>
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
