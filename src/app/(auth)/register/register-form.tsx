"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { signUp } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function RegisterForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (password !== String(form.get("confirm"))) {
      setError("Пароли не совпадают");
      return;
    }
    setPending(true);
    const { error } = await signUp.email({
      name: String(form.get("name")).trim(),
      email: String(form.get("email")).trim(),
      password,
    });
    setPending(false);
    if (error) {
      setError(
        error.code === "USER_ALREADY_EXISTS" || error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
          ? "Пользователь с такой почтой уже есть"
          : error.code === "PASSWORD_TOO_SHORT"
            ? "Пароль должен быть не короче 8 символов"
            : error.status === 429
              ? "Слишком много попыток. Подождите минуту."
              : "Не удалось зарегистрироваться. Проверьте данные.",
      );
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Регистрация</CardTitle>
        <CardDescription>Создайте учётную запись</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="grid gap-2">
            <Label htmlFor="name">Имя</Label>
            <Input id="name" name="name" autoComplete="name" required maxLength={100} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="email">Почта</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="password">Пароль</Label>
            <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="confirm">Пароль ещё раз</Label>
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required />
          </div>
          {/* Отдельное согласие на обработку персональных данных (152-ФЗ), урок 10 */}
          <div className="flex items-start gap-2 text-sm">
            <input id="consent" name="consent" type="checkbox" required className="mt-0.5 size-4 accent-primary" />
            <Label htmlFor="consent" className="leading-snug font-normal">
              Согласен на обработку персональных данных по{" "}
              <a href="/privacy" target="_blank" className="underline underline-offset-4">
                политике
              </a>
            </Label>
          </div>
          <Button type="submit" disabled={pending} className="w-full">
            {pending && <Loader2 className="animate-spin" />}
            Зарегистрироваться
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            Уже есть учётная запись?{" "}
            <Link href="/login" className="text-foreground underline underline-offset-4">
              Войти
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
