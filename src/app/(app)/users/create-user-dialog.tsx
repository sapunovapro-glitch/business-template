"use client";
import { useState, useTransition } from "react";
import { Loader2, Plus } from "lucide-react";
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
import { ROLES, ROLE_LABELS } from "@/lib/roles";
import { createUser } from "./actions";

export function CreateUserDialog() {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await createUser(Object.fromEntries(form));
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
        Добавить пользователя
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Новый пользователь</DialogTitle>
          <DialogDescription>Передайте пользователю почту и пароль для входа.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4">
          <FormField label="Имя" htmlFor="new-name" error={errors.name}>
            <Input id="new-name" name="name" required maxLength={100} aria-invalid={!!errors.name} />
          </FormField>
          <FormField label="Почта" htmlFor="new-email" error={errors.email}>
            <Input id="new-email" name="email" type="email" required aria-invalid={!!errors.email} />
          </FormField>
          <FormField label="Пароль" htmlFor="new-password" error={errors.password} hint="Не короче 8 символов">
            <Input
              id="new-password"
              name="password"
              type="text"
              minLength={8}
              required
              autoComplete="off"
              aria-invalid={!!errors.password}
            />
          </FormField>
          <FormField label="Роль" htmlFor="new-role" error={errors.role}>
            <NativeSelect id="new-role" name="role" defaultValue="manager">
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </NativeSelect>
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
