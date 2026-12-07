"use client";
import { useRef, useState, useTransition } from "react";
import { Loader2, Paperclip, Pencil, Plus, Trash2, X } from "lucide-react";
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
import { VIDEO_HINT } from "@/lib/video";
import { attachMaterial, deleteLesson, removeMaterial, saveLesson } from "./actions";

export type LessonValues = {
  id: string;
  title: string;
  position: number;
  content: string;
  videoUrl: string | null;
  published: boolean;
};

export function LessonDialog({ courseId, lesson, nextPosition }: { courseId: string; lesson?: LessonValues; nextPosition?: number }) {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const p = lesson ? `lesson-${lesson.id}` : "lesson-new";

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    startTransition(async () => {
      const result = await saveLesson({ ...data, courseId, id: lesson?.id ?? "" });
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
      {lesson ? (
        <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Изменить урок" />}>
          <Pencil />
        </DialogTrigger>
      ) : (
        <DialogTrigger render={<Button />}>
          <Plus />
          Добавить урок
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{lesson ? "Изменить урок" : "Новый урок"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-[6rem_1fr]">
            <FormField label="Номер" htmlFor={`${p}-position`} error={errors.position}>
              <Input id={`${p}-position`} name="position" type="number" min={1} required defaultValue={lesson?.position ?? nextPosition ?? 1} />
            </FormField>
            <FormField label="Название" htmlFor={`${p}-title`} error={errors.title}>
              <Input id={`${p}-title`} name="title" required maxLength={200} defaultValue={lesson?.title} />
            </FormField>
          </div>
          <FormField label="Видео" htmlFor={`${p}-video`} error={errors.videoUrl} hint={VIDEO_HINT}>
            <Input id={`${p}-video`} name="videoUrl" type="url" placeholder="https://" defaultValue={lesson?.videoUrl ?? ""} />
          </FormField>
          <FormField label="Текст урока" htmlFor={`${p}-content`} error={errors.content}>
            <Textarea id={`${p}-content`} name="content" rows={8} maxLength={20000} defaultValue={lesson?.content} />
          </FormField>
          <div className="flex items-center gap-2">
            <input id={`${p}-published`} name="published" type="checkbox" defaultChecked={lesson?.published ?? true} className="size-4 accent-primary" />
            <Label htmlFor={`${p}-published`}>Показывать ученикам</Label>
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

export function DeleteLessonButton({ lessonId, title }: { lessonId: string; title: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label="Удалить урок">
          <Trash2 />
        </Button>
      }
      title={`Удалить урок «${title}»?`}
      description="Урок и отметки учеников о прохождении будут удалены. Это нельзя отменить."
      onConfirm={async () => {
        const result = await deleteLesson({ lessonId });
        if (result.ok) toast.success(result.message);
        else toast.error(result.error);
        return result.ok;
      }}
    />
  );
}

/** Загрузка материала к уроку: сначала файл загружается, потом прикрепляется к уроку. */
export function AttachMaterialButton({ lessonId }: { lessonId: string }) {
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
        toast.error(data.error ?? "Не удалось загрузить файл");
        return;
      }
      const result = await attachMaterial({ lessonId, fileId: data.id });
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    });
  }

  return (
    <>
      <input ref={input} type="file" className="hidden" onChange={onChange} data-testid={`material-input-${lessonId}`} />
      <Button variant="ghost" size="sm" onClick={() => input.current?.click()} disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <Paperclip />}
        Материал
      </Button>
    </>
  );
}

export function RemoveMaterialButton({ materialId }: { materialId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Убрать материал"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await removeMaterial({ materialId });
          if (result.ok) toast.success(result.message);
          else toast.error(result.error);
        })
      }
    >
      <X />
    </Button>
  );
}
