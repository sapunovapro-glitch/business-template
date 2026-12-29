"use client";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { changePassword, createTelegramLink, unlinkTelegram, updateProfile } from "./actions";

export function ProfileForm({ name }: { name: string }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await updateProfile(Object.fromEntries(form));
      setErrors(result.ok ? {} : (result.fieldErrors ?? {}));
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <FormField label="Имя" htmlFor="profile-name" error={errors.name}>
        <Input id="profile-name" name="name" defaultValue={name} required maxLength={100} />
      </FormField>
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending && <Loader2 className="animate-spin" />}
        Сохранить
      </Button>
    </form>
  );
}

export function PasswordForm() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    startTransition(async () => {
      const result = await changePassword(Object.fromEntries(form));
      setErrors(result.ok ? {} : (result.fieldErrors ?? {}));
      if (result.ok) {
        toast.success(result.message);
        formElement.reset();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <FormField label="Текущий пароль" htmlFor="current-password" error={errors.currentPassword}>
        <Input id="current-password" name="currentPassword" type="password" autoComplete="current-password" required />
      </FormField>
      <FormField label="Новый пароль" htmlFor="new-password" error={errors.newPassword}>
        <Input id="new-password" name="newPassword" type="password" autoComplete="new-password" minLength={8} required />
      </FormField>
      <FormField label="Новый пароль ещё раз" htmlFor="confirm-password" error={errors.confirm}>
        <Input id="confirm-password" name="confirm" type="password" autoComplete="new-password" minLength={8} required />
      </FormField>
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending && <Loader2 className="animate-spin" />}
        Сменить пароль
      </Button>
    </form>
  );
}

// Модуль автоматизации, урок 2: подключение Telegram к боту школы
export function TelegramConnect({ linked }: { linked: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function connect() {
    startTransition(async () => {
      const result = await createTelegramLink();
      if (result.ok && result.data) setUrl(result.data.url);
      else if (!result.ok) toast.error(result.error);
    });
  }

  function disconnect() {
    startTransition(async () => {
      const result = await unlinkTelegram();
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    });
  }

  if (linked) {
    return (
      <div className="grid gap-3">
        <p className="text-sm">Telegram подключён. Уведомления приходят в бот школы.</p>
        <Button type="button" variant="outline" disabled={pending} onClick={disconnect} className="justify-self-start">
          {pending && <Loader2 className="animate-spin" />}
          Отключить
        </Button>
      </div>
    );
  }

  if (url) {
    return (
      <div className="grid gap-3">
        <p className="text-sm">Откройте ссылку и нажмите в Telegram «Запустить». Ссылка работает 15 минут и только один раз.</p>
        <Button render={<a href={url} target="_blank" rel="noreferrer" />} className="justify-self-start">
          Открыть бота в Telegram
        </Button>
        <p className="text-xs text-muted-foreground">После этого обновите страницу — здесь появится «Telegram подключён».</p>
      </div>
    );
  }

  return (
    <Button type="button" disabled={pending} onClick={connect} className="justify-self-start">
      {pending && <Loader2 className="animate-spin" />}
      Подключить Telegram
    </Button>
  );
}
