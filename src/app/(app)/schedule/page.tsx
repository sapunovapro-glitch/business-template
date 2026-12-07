import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { formatDate, formatMoney } from "@/lib/format";
import { minuteToTime } from "@/lib/schedule";
import { requirePermission } from "@/lib/session";
import { ConsultationTypeDialog, DayOffForm, RemoveDayOffButton, WorkingHoursForm } from "./schedule-forms";

// «Расписание» (урок 5): что можно забронировать и когда эксперт работает. Только эксперт.

export const metadata: Metadata = { title: "Расписание" };

export default async function SchedulePage() {
  await requirePermission("schedule.manage");
  const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const [types, hours, daysOff] = await Promise.all([
    db.consultationType.findMany({ orderBy: { createdAt: "asc" } }),
    db.workingHours.findMany(),
    db.dayOff.findMany({ where: { date: { gte: today } }, orderBy: { date: "asc" } }),
  ]);
  const hoursByDay = Object.fromEntries(
    hours.map((h) => [h.weekday, { start: minuteToTime(h.startMinute), end: minuteToTime(h.endMinute) }]),
  );

  return (
    <>
      <PageHeader title="Расписание" description="Виды консультаций, рабочие часы и выходные" actions={<ConsultationTypeDialog />} />

      <Card className="py-0">
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Консультация</TableHead>
                <TableHead>Длительность</TableHead>
                <TableHead>Цена</TableHead>
                <TableHead>Статус</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {types.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="pl-4 text-muted-foreground">
                    Добавьте первую консультацию — без неё записаться нельзя
                  </TableCell>
                </TableRow>
              )}
              {types.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="pl-4 font-medium">{t.title}</TableCell>
                  <TableCell>{t.durationMinutes} мин</TableCell>
                  <TableCell>{t.price.isZero() ? "Бесплатно" : formatMoney(t.price.toNumber())}</TableCell>
                  <TableCell>
                    {t.active ? <Badge variant="outline">Открыта</Badge> : <Badge variant="secondary">Закрыта</Badge>}
                  </TableCell>
                  <TableCell className="pr-4 text-right">
                    <ConsultationTypeDialog
                      type={{
                        id: t.id,
                        title: t.title,
                        description: t.description,
                        durationMinutes: t.durationMinutes,
                        price: t.price.toFixed(2),
                        active: t.active,
                      }}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Рабочие часы</CardTitle>
            <CardDescription>Когда ученики могут записаться. Снятая галочка — выходной</CardDescription>
          </CardHeader>
          <CardContent>
            <WorkingHoursForm hours={hoursByDay} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Выходные и отпуск</CardTitle>
            <CardDescription>В эти дни записаться нельзя</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <DayOffForm />
            {daysOff.length === 0 ? (
              <p className="text-sm text-muted-foreground">Выходных не запланировано.</p>
            ) : (
              <ul className="grid gap-1">
                {daysOff.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      {formatDate(d.date)} {d.note && <span className="text-muted-foreground">— {d.note}</span>}
                    </span>
                    <RemoveDayOffButton id={d.id} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
