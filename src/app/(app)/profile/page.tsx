import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { roleLabel } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { PasswordForm, ProfileForm } from "./profile-forms";

export const metadata: Metadata = { title: "Личный кабинет" };

export default async function ProfilePage() {
  const user = await requireUser();
  const [details, filesCount] = await Promise.all([
    db.user.findUnique({ where: { id: user.id }, select: { createdAt: true } }),
    db.fileUpload.count({ where: { ownerId: user.id } }),
  ]);

  return (
    <>
      <PageHeader title="Личный кабинет" description="Ваши данные и настройки входа" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{user.name}</CardTitle>
            <CardDescription>{user.email}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Роль</span>
              <Badge variant="secondary">{roleLabel(user.role)}</Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">С нами с</span>
              <span>{details ? formatDate(details.createdAt) : "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Файлов загружено</span>
              <span>{filesCount}</span>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Профиль</CardTitle>
            <CardDescription>Как вас видят другие пользователи</CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm name={user.name} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Пароль</CardTitle>
            <CardDescription>После смены пароля вы выйдете на других устройствах</CardDescription>
          </CardHeader>
          <CardContent>
            <PasswordForm />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
