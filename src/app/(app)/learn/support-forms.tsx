"use client";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { askCurator, createSupportLink, unlinkSupport } from "./support-actions";

export function SupportConnect({ linked }: { linked: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (linked) {
    return (
      <div className="grid gap-3">
        <p className="text-sm">Помощник подключён — пишите ему в Telegram в любое время.</p>
        <Button
          variant="outline"
          disabled={pending}
          className="justify-self-start"
          onClick={() =>
            startTransition(async () => {
              const result = await unlinkSupport();
              if (result.ok) toast.success(result.message);
              else toast.error(result.error);
            })
          }
        >
          {pending && <Loader2 className="animate-spin" />}
          Отключить помощника
        </Button>
      </div>
    );
  }
  if (url) {
    return (
      <div className="grid gap-3">
        <p className="text-sm">Откройте ссылку и нажмите в Telegram «Запустить». Ссылка работает 15 минут и только один раз.</p>
        <Button render={<a href={url} target="_blank" rel="noreferrer" />} className="justify-self-start">
          Открыть помощника в Telegram
        </Button>
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        Помощник отвечает круглосуточно: про ваши курсы, записи и оплаты, а сложные вопросы передаёт куратору. Подключая его, вы соглашаетесь на
        обработку переписки с ним — подробнее в <a href="/privacy" className="underline">политике</a>.
      </p>
      <Button
        disabled={pending}
        className="justify-self-start"
        onClick={() =>
          startTransition(async () => {
            const result = await createSupportLink();
            if (result.ok && result.data) setUrl(result.data.url);
            else if (!result.ok) toast.error(result.error);
          })
        }
      >
        {pending && <Loader2 className="animate-spin" />}
        Подключить помощника
      </Button>
    </div>
  );
}

export function AskCuratorForm() {
  const [error, setError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();
  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    startTransition(async () => {
      const result = await askCurator(data);
      setError(result.ok ? undefined : result.fieldErrors?.text);
      if (result.ok) {
        toast.success(result.message);
        form.reset();
      } else toast.error(result.error);
    });
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      <FormField label="Ваш вопрос" htmlFor="curator-question" error={error}>
        <Textarea id="curator-question" name="text" rows={3} maxLength={2000} required />
      </FormField>
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending && <Loader2 className="animate-spin" />}
        Спросить куратора
      </Button>
    </form>
  );
}
