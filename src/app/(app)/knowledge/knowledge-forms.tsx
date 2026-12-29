"use client";
import { useState, useTransition } from "react";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { deleteKnowledgeEntry, saveKnowledgeEntry } from "./actions";

type Entry = { id: string; kind: string; title: string; content: string };

export function KnowledgeForm({ kinds, entry, onDone }: { kinds: Record<string, string>; entry?: Entry; onDone?: () => void }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    startTransition(async () => {
      const result = await saveKnowledgeEntry(Object.fromEntries(form));
      setErrors(result.ok ? {} : (result.fieldErrors ?? {}));
      if (result.ok) {
        toast.success(result.message);
        if (!entry) formElement.reset();
        onDone?.();
      } else toast.error(result.error);
    });
  }

  const prefix = entry ? `kn-${entry.id}` : "kn-new";
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      {entry && <input type="hidden" name="id" value={entry.id} />}
      <FormField label="Тип" htmlFor={`${prefix}-kind`} error={errors.kind}>
        <NativeSelect id={`${prefix}-kind`} name="kind" defaultValue={entry?.kind ?? "faq"}>
          {Object.entries(kinds).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <FormField label="О чём" htmlFor={`${prefix}-title`} error={errors.title}>
        <Input id={`${prefix}-title`} name="title" defaultValue={entry?.title} placeholder="Можно ли вернуть деньги?" maxLength={150} required />
      </FormField>
      <FormField label="Текст" htmlFor={`${prefix}-content`} error={errors.content}>
        <Textarea
          id={`${prefix}-content`}
          name="content"
          defaultValue={entry?.content}
          rows={4}
          maxLength={3000}
          placeholder="Да, в течение 14 дней после оплаты, если пройдено не больше двух уроков."
          required
        />
      </FormField>
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending && <Loader2 className="animate-spin" />}
        {entry ? "Сохранить" : "Добавить"}
      </Button>
    </form>
  );
}

export function KnowledgeItem({ entry, kinds }: { entry: Entry; kinds: Record<string, string> }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <KnowledgeForm kinds={kinds} entry={entry} onDone={() => setEditing(false)} />;
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="grid gap-1">
        <p className="font-medium">{entry.title}</p>
        <p className="whitespace-pre-line text-sm text-muted-foreground">{entry.content}</p>
      </div>
      <div className="flex shrink-0 gap-1">
        <Button variant="ghost" size="icon-sm" aria-label="Изменить запись" onClick={() => setEditing(true)}>
          <Pencil />
        </Button>
        <ConfirmDialog
          trigger={
            <Button variant="ghost" size="icon-sm" aria-label="Удалить запись">
              <Trash2 />
            </Button>
          }
          title={`Удалить «${entry.title}»?`}
          description="ИИ перестанет об этом знать."
          onConfirm={async () => {
            const result = await deleteKnowledgeEntry({ id: entry.id });
            if (result.ok) toast.success(result.message);
            else toast.error(result.error);
            return result.ok;
          }}
        />
      </div>
    </div>
  );
}
