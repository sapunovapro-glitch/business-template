"use client";
import { useState, useTransition } from "react";
import { Loader2, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { COURSE_FORMAT_LABELS } from "@/lib/catalog";
import { createCourse, updateCourse } from "./actions";

export type CourseFormValues = {
  id: string;
  title: string;
  description: string;
  price: string;
  durationWeeks: number | null;
  paymentLink: string | null;
  directionId: string | null;
  format: string;
  published: boolean;
};

// Одно окно и для добавления, и для изменения курса.
export function CourseFormDialog({ course, directions = [] }: { course?: CourseFormValues; directions?: { id: string; title: string }[] }) {
  const isEdit = Boolean(course);
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const prefix = course ? `course-${course.id}` : "course-new";

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    startTransition(async () => {
      const result = course ? await updateCourse({ ...data, id: course.id }) : await createCourse(data);
      if (result.ok) {
        toast.success(result.message);
        setErrors({});
        setOpen(false);
      } else {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isEdit ? (
        <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Изменить курс" />}>
          <Pencil />
        </DialogTrigger>
      ) : (
        <DialogTrigger render={<Button />}>
          <Plus />
          Добавить курс
        </DialogTrigger>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? "Изменить курс" : "Новый курс"}</DialogTitle>
          <DialogDescription>Название и цену увидят ученики.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4">
          <FormField label="Название" htmlFor={`${prefix}-title`} error={errors.title}>
            <Input
              id={`${prefix}-title`}
              name="title"
              required
              maxLength={150}
              defaultValue={course?.title}
              aria-invalid={!!errors.title}
            />
          </FormField>
          <FormField label="Описание" htmlFor={`${prefix}-description`} error={errors.description}>
            <Textarea
              id={`${prefix}-description`}
              name="description"
              maxLength={2000}
              rows={3}
              defaultValue={course?.description}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Цена, ₽" htmlFor={`${prefix}-price`} error={errors.price}>
              <Input
                id={`${prefix}-price`}
                name="price"
                type="number"
                min={0}
                step="0.01"
                required
                defaultValue={course?.price}
                aria-invalid={!!errors.price}
              />
            </FormField>
            <FormField label="Длительность, недель" htmlFor={`${prefix}-weeks`} error={errors.durationWeeks}>
              <Input
                id={`${prefix}-weeks`}
                name="durationWeeks"
                type="number"
                min={1}
                step={1}
                defaultValue={course?.durationWeeks ?? ""}
                aria-invalid={!!errors.durationWeeks}
              />
            </FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Направление" htmlFor={`${prefix}-direction`}>
              <NativeSelect id={`${prefix}-direction`} name="directionId" defaultValue={course?.directionId ?? ""}>
                <option value="">Без направления</option>
                {directions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Формат" htmlFor={`${prefix}-format`} error={errors.format}>
              <NativeSelect id={`${prefix}-format`} name="format" defaultValue={course?.format ?? "online"}>
                {Object.entries(COURSE_FORMAT_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
          </div>
          <FormField
            label="Ссылка на оплату"
            htmlFor={`${prefix}-link`}
            error={errors.paymentLink}
            hint="Необязательно. Ссылка из личного кабинета банка — для оплаты по ссылке"
          >
            <Input
              id={`${prefix}-link`}
              name="paymentLink"
              type="url"
              placeholder="https://"
              defaultValue={course?.paymentLink ?? ""}
              aria-invalid={!!errors.paymentLink}
            />
          </FormField>
          <div className="flex items-center gap-2">
            <input
              id={`${prefix}-published`}
              name="published"
              type="checkbox"
              defaultChecked={course?.published ?? true}
              className="size-4 accent-primary"
            />
            <Label htmlFor={`${prefix}-published`}>Показывать ученикам</Label>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {isEdit ? "Сохранить" : "Добавить"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
