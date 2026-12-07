"use client";
import { useState, useTransition } from "react";
import { Loader2, Plus, Upload } from "lucide-react";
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
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS } from "@/lib/leads";
import { addLeadComment, assignLead, changeLeadStatus, createLead, previewImport, runImport } from "./actions";

export function CreateLeadDialog({ courses }: { courses: { id: string; title: string }[] }) {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    startTransition(async () => {
      const result = await createLead(data);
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
      <DialogTrigger render={<Button />}>
        <Plus />
        Добавить заявку
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Новая заявка</DialogTitle>
          <DialogDescription>Например, после звонка или сообщения в мессенджере</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4">
          <FormField label="Имя" htmlFor="lead-name" error={errors.name}>
            <Input id="lead-name" name="name" required maxLength={100} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Телефон" htmlFor="lead-phone" error={errors.phone}>
              <Input id="lead-phone" name="phone" type="tel" required placeholder="+7 900 000-00-00" />
            </FormField>
            <FormField label="Почта" htmlFor="lead-email" error={errors.email}>
              <Input id="lead-email" name="email" type="email" />
            </FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Откуда пришла" htmlFor="lead-source">
              <NativeSelect id="lead-source" name="source" defaultValue="call">
                {Object.entries(LEAD_SOURCE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Курс" htmlFor="lead-course">
              <NativeSelect id="lead-course" name="courseId" defaultValue="">
                <option value="">Не выбран</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
          </div>
          <FormField label="Комментарий" htmlFor="lead-comment">
            <Textarea id="lead-comment" name="comment" rows={2} maxLength={1000} />
          </FormField>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Добавить
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Summary = { total: number; added: number; duplicates: number; errors: string[]; preview: { name: string; phone: string; status: string }[] };

/** Загрузка из Excel: файл → что загрузится → подтверждение. */
export function ImportLeadsDialog() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [pending, startTransition] = useTransition();

  function reset() {
    setText(null);
    setSummary(null);
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) {
      toast.error("Нужен файл CSV. В Excel: Файл → Сохранить как → CSV UTF-8");
      return;
    }
    const content = await file.text();
    setText(content);
    startTransition(async () => {
      const result = await previewImport({ text: content });
      if (result.ok && result.data) setSummary(result.data);
      else if (!result.ok) toast.error(result.error);
    });
  }

  function confirm() {
    if (!text) return;
    startTransition(async () => {
      const result = await runImport({ text });
      if (result.ok) {
        toast.success(result.message);
        setOpen(false);
        reset();
      } else toast.error(result.error);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) reset();
      }}
    >
      <DialogTrigger render={<Button variant="outline" />}>
        <Upload />
        Загрузить из Excel
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Загрузка заявок из Excel</DialogTitle>
          <DialogDescription>
            В Excel: Файл → Сохранить как → «CSV UTF-8». Первая строка — заголовки: Имя, Телефон, Почта, Источник, Статус,
            Комментарий. Заявки с уже известным телефоном не повторяются.
          </DialogDescription>
        </DialogHeader>
        <Input type="file" accept=".csv,text/csv" onChange={onFile} aria-label="Файл CSV" />
        {pending && !summary && <Loader2 className="mx-auto animate-spin" />}
        {summary && (
          <div className="grid gap-2 text-sm" data-testid="import-summary">
            <p>
              Строк в файле: {summary.total}. Будет добавлено: <b>{summary.added}</b>. Дублей пропущено: {summary.duplicates}.
            </p>
            {summary.preview.length > 0 && (
              <ul className="list-inside list-disc text-muted-foreground">
                {summary.preview.map((p) => (
                  <li key={p.phone}>
                    {p.name}, {p.phone} — {p.status}
                  </li>
                ))}
              </ul>
            )}
            {summary.errors.length > 0 && (
              <div className="text-destructive">
                {summary.errors.map((e) => (
                  <div key={e}>{e}</div>
                ))}
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button onClick={confirm} disabled={pending || !summary || summary.added === 0}>
            {pending && summary && <Loader2 className="animate-spin" />}
            Загрузить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LeadStatusSelect({ leadId, status }: { leadId: string; status: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <NativeSelect
      aria-label="Статус заявки"
      defaultValue={status}
      disabled={pending}
      className="w-48"
      onChange={(e) => {
        const value = e.target.value;
        startTransition(async () => {
          const result = await changeLeadStatus({ leadId, status: value });
          if (result.ok) {
            if (result.message) toast.success(result.message);
          } else toast.error(result.error);
        });
      }}
    >
      {Object.entries(LEAD_STATUS_LABELS).map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </NativeSelect>
  );
}

export function AssignSelect({ leadId, assigneeId, staff }: { leadId: string; assigneeId: string | null; staff: { id: string; name: string }[] }) {
  const [pending, startTransition] = useTransition();
  return (
    <NativeSelect
      aria-label="Ответственный"
      defaultValue={assigneeId ?? ""}
      disabled={pending}
      className="w-48"
      onChange={(e) => {
        const value = e.target.value;
        startTransition(async () => {
          const result = await assignLead({ leadId, assigneeId: value });
          if (result.ok) toast.success(result.message);
          else toast.error(result.error);
        });
      }}
    >
      <option value="">Не назначен</option>
      {staff.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </NativeSelect>
  );
}

export function CommentForm({ leadId }: { leadId: string }) {
  const [pending, startTransition] = useTransition();
  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const text = String(new FormData(form).get("text") ?? "");
    startTransition(async () => {
      const result = await addLeadComment({ leadId, text });
      if (result.ok) {
        toast.success(result.message);
        form.reset();
      } else toast.error(result.error);
    });
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-2">
      <Textarea name="text" rows={2} maxLength={1000} placeholder="Например: перезвонить в пятницу" aria-label="Комментарий" />
      <div>
        <Button type="submit" size="sm" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          Добавить комментарий
        </Button>
      </div>
    </form>
  );
}
