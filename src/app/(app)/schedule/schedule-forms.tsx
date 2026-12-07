"use client";
import { useState, useTransition } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/action-result";
import { addDayOff, removeDayOff, saveConsultationType, saveWorkingHours } from "./actions";

function useSubmit(action: (data: Record<string, unknown>) => Promise<ActionResult>, onOk?: () => void) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    startTransition(async () => {
      const result = await action(data);
      if (result.ok) {
        setErrors({});
        toast.success(result.message);
        onOk?.();
      } else {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
      }
    });
  }
  return { errors, pending, onSubmit };
}

export type TypeValues = {
  id: string;
  title: string;
  description: string;
  durationMinutes: number;
  price: string;
  active: boolean;
};

export function ConsultationTypeDialog({ type }: { type?: TypeValues }) {
  const [open, setOpen] = useState(false);
  const { errors, pending, onSubmit } = useSubmit(saveConsultationType, () => setOpen(false));
  const p = type ? `type-${type.id}` : "type-new";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {type ? (
        <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Изменить консультацию" />}>
          <Pencil />
        </DialogTrigger>
      ) : (
        <DialogTrigger render={<Button />}>
          <Plus />
          Добавить консультацию
        </DialogTrigger>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{type ? "Изменить консультацию" : "Новая консультация"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4">
          {type && <input type="hidden" name="id" value={type.id} />}
          <FormField label="Название" htmlFor={`${p}-title`} error={errors.title}>
            <Input id={`${p}-title`} name="title" required maxLength={120} defaultValue={type?.title} />
          </FormField>
          <FormField label="Описание" htmlFor={`${p}-description`} error={errors.description}>
            <Textarea id={`${p}-description`} name="description" rows={2} maxLength={1000} defaultValue={type?.description} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Длительность, минут" htmlFor={`${p}-duration`} error={errors.durationMinutes}>
              <Input id={`${p}-duration`} name="durationMinutes" type="number" min={15} step={15} required defaultValue={type?.durationMinutes ?? 60} />
            </FormField>
            <FormField label="Цена, ₽" htmlFor={`${p}-price`} error={errors.price} hint="0 — бесплатно">
              <Input id={`${p}-price`} name="price" type="number" min={0} step="0.01" required defaultValue={type?.price ?? "0"} />
            </FormField>
          </div>
          <div className="flex items-center gap-2">
            <input id={`${p}-active`} name="active" type="checkbox" defaultChecked={type?.active ?? true} className="size-4 accent-primary" />
            <Label htmlFor={`${p}-active`}>Открыта для записи</Label>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Сохранить
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const DAYS = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];

export function WorkingHoursForm({ hours }: { hours: Record<number, { start: string; end: string } | undefined> }) {
  const { errors, pending, onSubmit } = useSubmit(saveWorkingHours);
  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      {DAYS.map((label, i) => {
        const d = i + 1;
        const value = hours[d];
        return (
          <div key={d} className="grid grid-cols-[1.5rem_8rem_1fr] items-center gap-2 sm:grid-cols-[1.5rem_9rem_7rem_7rem_1fr]">
            <input id={`on${d}`} name={`on${d}`} type="checkbox" defaultChecked={Boolean(value)} className="size-4 accent-primary" />
            <Label htmlFor={`on${d}`}>{label}</Label>
            <div className="col-span-3 flex items-center gap-2 sm:col-span-2">
              <Input name={`start${d}`} aria-label={`${label}: начало`} placeholder="10:00" defaultValue={value?.start ?? "10:00"} className="w-24" />
              <span>—</span>
              <Input name={`end${d}`} aria-label={`${label}: конец`} placeholder="18:00" defaultValue={value?.end ?? "18:00"} className="w-24" />
            </div>
            {errors[`start${d}`] && <p className="col-span-3 text-sm text-destructive sm:col-span-1">{errors[`start${d}`]}</p>}
          </div>
        );
      })}
      <div>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          Сохранить рабочие часы
        </Button>
      </div>
    </form>
  );
}

export function DayOffForm() {
  const { errors, pending, onSubmit } = useSubmit(addDayOff);
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2">
      <FormField label="Дата" htmlFor="dayoff-date" error={errors.date}>
        <Input id="dayoff-date" name="date" type="date" required className="w-40" />
      </FormField>
      <FormField label="Причина" htmlFor="dayoff-note" error={errors.note}>
        <Input id="dayoff-note" name="note" maxLength={100} placeholder="Отпуск" className="w-40" />
      </FormField>
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        Добавить выходной
      </Button>
    </form>
  );
}

export function RemoveDayOffButton({ id }: { id: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label="Убрать выходной">
          <Trash2 />
        </Button>
      }
      title="Убрать выходной?"
      description="В этот день снова можно будет записаться."
      confirmLabel="Убрать"
      onConfirm={async () => {
        const result = await removeDayOff({ id });
        if (result.ok) toast.success(result.message);
        else toast.error(result.error);
        return result.ok;
      }}
    />
  );
}
