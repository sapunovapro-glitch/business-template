"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { signIn } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function LoginForm({ nextPath, signUpEnabled }: { nextPath: string; signUpEnabled: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(event.currentTarget);
    const { error } = await signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    setPending(false);
    if (error) {
      setError(
        error.code === "INVALID_ORIGIN"
          ? "Вход с этого адреса не разрешён. Проверьте BETTER_AUTH_URL в настройках (.env)."
          : error.status === 403
            ? "Учётная запись заблокирована. Обратитесь к администратору."
            : error.status === 429
              ? "Слишком много попыток. Подождите минуту."
              : "Неверная почта или пароль",
      );
      return;
    }
    router.replace(nextPath);
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Вход</CardTitle>
        <CardDescription>Введите почту и пароль</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="grid gap-2">
            <Label htmlFor="email">Почта</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="password">Пароль</Label>
            <Input id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          <Button type="submit" disabled={pending} className="w-full">
            {pending && <Loader2 className="animate-spin" />}
            Войти
          </Button>
          {signUpEnabled && (
            <p className="text-center text-sm text-muted-foreground">
              Нет учётной записи?{" "}
              <Link href="/register" className="text-foreground underline underline-offset-4">
                Зарегистрироваться
              </Link>
            </p>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
