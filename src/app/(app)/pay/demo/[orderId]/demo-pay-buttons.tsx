"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { demoPay } from "@/app/(app)/purchases/actions";

export function DemoPayButtons({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function pay(result: "paid" | "failed") {
    startTransition(async () => {
      const response = await demoPay({ orderId, result });
      if (response.ok && response.data) router.push(response.data.url);
      else if (!response.ok) toast.error(response.error);
    });
  }

  return (
    <div className="grid gap-2">
      <Button onClick={() => pay("paid")} disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        Оплатить успешно
      </Button>
      <Button variant="outline" onClick={() => pay("failed")} disabled={pending}>
        Отказ: недостаточно средств
      </Button>
    </div>
  );
}
