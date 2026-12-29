import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getParam } from "@/lib/table-params";
import { readUnsubscribeToken } from "@/lib/unsubscribe";
import { UnsubscribeForm } from "./unsubscribe-form";

// Страница из ссылки «Отписаться» в письме (модуль автоматизации, урок 2).
// Отписка — по кнопке, а не сразу при открытии: почтовые программы иногда сами открывают ссылки из писем.

export const metadata: Metadata = { title: "Отписка от рассылки" };

export default async function UnsubscribePage({ searchParams }: PageProps<"/unsubscribe">) {
  const token = getParam(await searchParams, "t") ?? "";
  const email = token ? readUnsubscribeToken(token) : null;

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle>Отписка от рассылки</CardTitle>
        <CardDescription>
          {email ? `Больше не присылать письма на ${email}?` : "Ссылка повреждена. Откройте ссылку «Отписаться» из письма ещё раз."}
        </CardDescription>
      </CardHeader>
      {email && (
        <CardContent>
          <UnsubscribeForm token={token} />
        </CardContent>
      )}
    </Card>
  );
}
