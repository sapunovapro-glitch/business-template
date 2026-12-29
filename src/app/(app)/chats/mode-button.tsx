"use client";
import { useTransition } from "react";
import { Bot, Loader2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setChatMode } from "./actions";

export function ModeButton({ id, mode }: { id: string; mode: string }) {
  const [pending, startTransition] = useTransition();
  const next = mode === "ai" ? "expert" : "ai";
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await setChatMode({ id, mode: next });
          if (result.ok) toast.success(result.message);
          else toast.error(result.error);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : next === "ai" ? <Bot /> : <UserRound />}
      {next === "ai" ? "Вернуть ИИ" : "Отвечу сам"}
    </Button>
  );
}
