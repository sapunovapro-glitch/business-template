"use client";
import { useState, useTransition } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { FormField } from "@/components/form-field";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { submitRequest } from "./actions";

export function RequestForm({ courses, courseId }: { courses: { id: string; title: string }[]; courseId?: string }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    startTransition(async () => {
      const result = await submitRequest(data);
      if (result.ok) setDone(result.message ?? "Спасибо!");
      else {
        setErrors(result.fieldErrors ?? {});
        setError(result.error);
      }
    });
  }

  if (done) {
    return (
      <Alert>
        <CheckCircle2 />
        <AlertTitle>Заявка отправлена</AlertTitle>
        <AlertDescription>{done}</AlertDescription>
      </Alert>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      {error && <p className="text-sm text-destructive">{error}</p>}
      <FormField label="Имя" htmlFor="req-name" error={errors.name}>
        <Input id="req-name" name="name" required maxLength={100} autoComplete="name" />
      </FormField>
      <FormField label="Телефон" htmlFor="req-phone" error={errors.phone}>
        <Input id="req-phone" name="phone" type="tel" required autoComplete="tel" placeholder="+7 900 000-00-00" />
      </FormField>
      <FormField label="Почта" htmlFor="req-email" error={errors.email} hint="Необязательно">
        <Input id="req-email" name="email" type="email" autoComplete="email" />
      </FormField>
      {courses.length > 0 && (
        <FormField label="Курс" htmlFor="req-course">
          <NativeSelect id="req-course" name="courseId" defaultValue={courseId ?? ""}>
            <option value="">Помогите выбрать</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      )}
      <FormField label="Вопрос" htmlFor="req-comment" hint="Необязательно">
        <Textarea id="req-comment" name="comment" rows={3} maxLength={1000} />
      </FormField>
      {/* Ловушка для роботов: людям не видна */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <div className="flex items-start gap-2">
        <input id="req-consent" name="consent" type="checkbox" required className="mt-0.5 size-4 accent-primary" />
        <Label htmlFor="req-consent" className="leading-snug font-normal">
          Согласен на обработку персональных данных по{" "}
          <a href="/privacy" target="_blank" className="underline underline-offset-4">
            политике
          </a>
        </Label>
      </div>
      {errors.consent && <p className="text-sm text-destructive">{errors.consent}</p>}
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        Отправить заявку
      </Button>
    </form>
  );
}
