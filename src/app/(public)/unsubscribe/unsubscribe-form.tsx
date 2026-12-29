"use client";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { unsubscribe } from "./actions";

export function UnsubscribeForm({ token }: { token: string }) {
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (done) return <p className="text-sm">{done}</p>;

  return (
    <div className="grid gap-3">
      <Button
        type="button"
        disabled={pending}
        className="justify-self-start"
        onClick={() =>
          startTransition(async () => {
            const result = await unsubscribe({ token });
            if (result.ok) setDone(result.message ?? "Готово");
            else setError(result.error);
          })
        }
      >
        {pending && <Loader2 className="animate-spin" />}
        Отписаться
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
