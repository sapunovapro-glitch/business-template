import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, Lock } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatDateTime, formatMoney, plural } from "@/lib/format";
import { paidCourseIds } from "@/lib/learning";
import { orderStatusLabel } from "@/lib/payments";
import { requirePermission } from "@/lib/session";
import { QUESTION_STATUS_LABELS } from "@/lib/support-text";
import { supportBotToken } from "@/lib/telegram";
import { AskCuratorForm, SupportConnect } from "./support-forms";

// «Мой кабинет» (урок 6): всё по ученику на одном экране — курсы и прогресс, ближайшие записи, оплаты.
// Ученик видит только своё: каждый запрос отфильтрован по его id из сессии.

export const metadata: Metadata = { title: "Мой кабинет" };

export default async function LearnPage() {
  const user = await requirePermission("learn.view");
  const paid = await paidCourseIds(user.id);

  const [courses, bookings, orders, done, supportLinked, questions] = await Promise.all([
    db.course.findMany({
      where: { OR: [{ id: { in: [...paid] } }, { published: true }] },
      orderBy: { createdAt: "asc" },
      include: { lessons: { where: { published: true }, select: { id: true } } },
    }),
    db.booking.findMany({
      where: { userId: user.id, status: "active", startsAt: { gte: new Date() } },
      orderBy: { startsAt: "asc" },
      take: 3,
      include: { type: { select: { title: true } } },
    }),
    db.order.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 5 }),
    db.lessonProgress.findMany({ where: { userId: user.id }, select: { lessonId: true } }),
    // Модуль автоматизации, урок 5: помощник в Telegram и вопросы куратору — только свои
    db.botContact.count({ where: { bot: "support", userId: user.id } }),
    db.supportQuestion.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  const doneIds = new Set(done.map((d) => d.lessonId));
  const myCourses = courses.filter((c) => paid.has(c.id));
  const otherCourses = courses.filter((c) => !paid.has(c.id));

  return (
    <>
      <PageHeader title="Мой кабинет" description={`Здравствуйте, ${user.name}!`} />

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Мои курсы</h2>
        {myCourses.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Пока нет оплаченных курсов. <Link href="/purchases" className="underline">Выбрать курс</Link>
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {myCourses.map((course) => {
              const total = course.lessons.length;
              const completed = course.lessons.filter((l) => doneIds.has(l.id)).length;
              const percent = total ? Math.round((completed / total) * 100) : 0;
              return (
                <Card key={course.id} data-testid="my-course">
                  <CardHeader>
                    <CardTitle>{course.title}</CardTitle>
                    <CardDescription>
                      Пройдено {completed} из {total}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Прогресс">
                      <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
                    </div>
                  </CardContent>
                  <CardFooter>
                    <Button className="w-full" render={<Link href={`/learn/${course.id}`} />}>
                      {completed > 0 ? "Продолжить" : "Начать"}
                    </Button>
                  </CardFooter>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {otherCourses.length > 0 && (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Другие курсы школы</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {otherCourses.map((course) => (
              <Card key={course.id}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Lock className="size-4 text-muted-foreground" />
                    {course.title}
                  </CardTitle>
                  <CardDescription>
                    {course.lessons.length} {plural(course.lessons.length, ["урок", "урока", "уроков"])} · {formatMoney(course.price.toNumber())}
                  </CardDescription>
                </CardHeader>
                <CardFooter>
                  <Button variant="outline" className="w-full" render={<Link href="/purchases" />}>
                    Купить
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Ближайшие консультации</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {bookings.length === 0 ? (
              <span className="text-muted-foreground">Записей нет.</span>
            ) : (
              bookings.map((b) => (
                <div key={b.id} className="flex items-center gap-2">
                  <CalendarCheck className="size-4 text-muted-foreground" />
                  {formatDateTime(b.startsAt)} — {b.type.title}
                </div>
              ))
            )}
          </CardContent>
          <CardFooter>
            <Button variant="outline" render={<Link href="/booking" />}>
              Записаться
            </Button>
          </CardFooter>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Последние оплаты</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {orders.length === 0 ? (
              <span className="text-muted-foreground">Оплат пока не было.</span>
            ) : (
              orders.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{o.title}</span>
                  <span className="flex items-center gap-2">
                    {formatMoney(o.amount.toNumber())}
                    <Badge variant={o.status === "paid" ? "default" : "outline"}>{orderStatusLabel(o.status)}</Badge>
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Вопросы куратору</CardTitle>
            <CardDescription>Ответ придёт сюда{supportLinked ? " и в Telegram" : ""}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {questions.map((q) => (
              <div key={q.id} className="grid gap-1 text-sm" data-testid="my-question">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{q.text}</span>
                  <Badge variant={q.status === "answered" ? "default" : "outline"}>{QUESTION_STATUS_LABELS[q.status] ?? q.status}</Badge>
                </div>
                {q.answer && <p className="whitespace-pre-line text-muted-foreground">{q.answer}</p>}
              </div>
            ))}
            <AskCuratorForm />
          </CardContent>
        </Card>
        {supportBotToken() && (
          <Card>
            <CardHeader>
              <CardTitle>Помощник в Telegram</CardTitle>
            </CardHeader>
            <CardContent>
              <SupportConnect linked={supportLinked > 0} />
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
