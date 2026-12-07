"use client";
import { useRef, useState, useTransition } from "react";
import { ImagePlus, Layers, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { addDirection, deleteDirection, importCourses, setCourseCover } from "./actions";

// Инструменты каталога для эксперта (урок 9): обложка курса, направления, загрузка курсов из Excel.

export function CoverButton({ courseId, hasCover }: { courseId: string; hasCover: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();

  function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    startTransition(async () => {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/files", { method: "POST", body: form });
      const data = (await response.json()) as { id?: string; error?: string };
      if (!response.ok || !data.id) {
        toast.error(data.error ?? "Не удалось загрузить картинку");
        return;
      }
      const result = await setCourseCover({ courseId, fileId: data.id });
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    });
  }

  return (
    <>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onChange} data-testid={`cover-input-${courseId}`} />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={hasCover ? "Заменить обложку" : "Добавить обложку"}
        disabled={pending}
        onClick={() => input.current?.click()}
      >
        {pending ? <Loader2 className="animate-spin" /> : <ImagePlus />}
      </Button>
    </>
  );
}

export function DirectionsDialog({ directions }: { directions: { id: string; title: string; count: number }[] }) {
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const title = String(new FormData(form).get("title") ?? "");
    startTransition(async () => {
      const result = await addDirection({ title });
      if (result.ok) {
        toast.success(result.message);
        form.reset();
      } else toast.error(result.error);
    });
  }

  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>
        <Layers />
        Направления
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Направления курсов</DialogTitle>
          <DialogDescription>По ним ученики фильтруют каталог: «Маркетинг», «Дизайн»…</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex gap-2">
          <Input name="title" placeholder="Новое направление" maxLength={60} required aria-label="Название направления" />
          <Button type="submit" disabled={pending}>
            Добавить
          </Button>
        </form>
        <ul className="grid gap-1 text-sm">
          {directions.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2">
              <span>
                {d.title} <span className="text-muted-foreground">· курсов: {d.count}</span>
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Удалить направление «${d.title}»`}
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await deleteDirection({ id: d.id });
                    if (result.ok) toast.success(result.message);
                    else toast.error(result.error);
                  })
                }
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

export function ImportCoursesDialog() {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<{ added: number; skipped: number; errors: string[] } | null>(null);
  const [pending, startTransition] = useTransition();

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) {
      toast.error("Нужен файл CSV. В Excel: Файл → Сохранить как → CSV UTF-8");
      return;
    }
    const text = await file.text();
    startTransition(async () => {
      const result = await importCourses({ text });
      if (result.ok && result.data) {
        setReport(result.data);
        toast.success(result.message);
      } else if (!result.ok) toast.error(result.error);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) setReport(null);
      }}
    >
      <DialogTrigger render={<Button variant="outline" />}>
        <Upload />
        Загрузить из Excel
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Загрузка курсов из Excel</DialogTitle>
          <DialogDescription>
            В Excel: Файл → Сохранить как → «CSV UTF-8». Столбцы: Название, Описание, Цена, Длительность, Направление, Формат. Курсы с тем же
            названием не повторяются.
          </DialogDescription>
        </DialogHeader>
        <Input type="file" accept=".csv,text/csv" onChange={onFile} aria-label="Файл CSV с курсами" disabled={pending} />
        {pending && <Loader2 className="mx-auto animate-spin" />}
        {report && (
          <div className="grid gap-1 text-sm" data-testid="courses-import-report">
            <p>
              Добавлено: <b>{report.added}</b>. Уже были: {report.skipped}.
            </p>
            {report.errors.map((e) => (
              <p key={e} className="text-destructive">
                {e}
              </p>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
