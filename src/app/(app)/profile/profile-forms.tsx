"use client";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { changePassword, updateProfile } from "./actions";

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
