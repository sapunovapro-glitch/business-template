"use client";
import { useState, useTransition } from "react";
import { Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addCompetitor, collectNow, deleteCompetitor } from "./actions";

export function AddCompetitorForm() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    startTransition(async () => {
      const result = await addCompetitor(data);
      setErrors(result.ok ? {} : (result.fieldErrors ?? {}));
      if (result.ok) {
        toast.success(result.message);
        form.reset();
      } else toast.error(result.error);
    });
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      <FormField label="Школа" htmlFor="competitor-name" error={errors.name}>
        <Input id="competitor-name" name="name" placeholder="Школа Ивана" maxLength={100} required />
      </FormField>
      <FormField label="Страница с курсами и ценами" htmlFor="competitor-url" error={errors.url}>
        <Input id="competitor-url" name="url" type="url" placeholder="https://…" maxLength={500} required />
      </FormField>
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending && <Loader2 className="animate-spin" />}
        Добавить
      </Button>
    </form>
  );
}

export function CollectButton() {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await collectNow();
          if (result.ok) toast.success(result.message);
          else toast.error(result.error);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
      {pending ? "Собираю…" : "Собрать сейчас"}
    </Button>
  );
}

export function DeleteCompetitorButton({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`Удалить ${name}`}>
          <Trash2 />
        </Button>
      }
      title={`Удалить «${name}»?`}
      description="Вместе с историей цен."
      onConfirm={async () => {
        const result = await deleteCompetitor({ id });
        if (result.ok) toast.success(result.message);
        else toast.error(result.error);
        return result.ok;
      }}
    />
  );
}
