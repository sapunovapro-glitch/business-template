"use client";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

// Показывается, если на странице произошла непредвиденная ошибка.
// Подробности ошибки пользователь не видит — они есть в логах сервера.

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[60svh] flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="grid gap-1">
        <h1 className="text-lg font-medium">Что-то пошло не так</h1>
        <p className="text-sm text-muted-foreground">
          Попробуйте ещё раз. Если ошибка повторяется, сообщите администратору
          {error.digest ? ` (код ошибки: ${error.digest})` : ""}.
        </p>
      </div>
      <Button onClick={reset}>Попробовать снова</Button>
    </div>
  );
}
