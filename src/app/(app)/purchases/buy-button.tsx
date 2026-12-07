"use client";
import { useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { startPayment } from "./actions";

export function BuyButton({ courseId }: { courseId: string }) {
  const [pending, startTransition] = useTransition();

  function onClick() {
    startTransition(async () => {
      const result = await startPayment({ courseId });
      if (result.ok && result.data) {
        // Переходим на страницу оплаты банка (или учебной кассы)
        window.location.href = result.data.url;
      } else if (!result.ok) {
        toast.error(result.error);
      }
    });
  }

  return (
    <Button onClick={onClick} disabled={pending}>
      {pending && <Loader2 className="animate-spin" />}
      Оплатить
    </Button>
  );
}
