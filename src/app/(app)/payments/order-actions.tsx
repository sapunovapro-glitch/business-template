"use client";
import { useTransition } from "react";
import { Ban, CheckCircle2, MoreHorizontal, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { cancelOrder, markPaid, markRefunded } from "./actions";

async function notify(promise: Promise<ActionResult>) {
  const result = await promise;
  if (result.ok) {
    if (result.message) toast.success(result.message);
    return true;
  }
  toast.error(result.error);
  return false;
}

export function OrderActions({ orderId, status }: { orderId: string; status: string }) {
  const [pending, startTransition] = useTransition();

  if (status === "paid") {
    return (
      <ConfirmDialog
        trigger={
          <Button variant="ghost" size="sm" disabled={pending}>
            <Undo2 />
            Возврат
          </Button>
        }
        title="Отметить возврат?"
        description="Сначала сделайте возврат в личном кабинете банка. Здесь мы только отмечаем, что деньги вернули."
        confirmLabel="Отметить возврат"
        onConfirm={() => notify(markRefunded({ orderId }))}
      />
    );
  }

  if (status === "pending" || status === "failed") {
    return (
      <div className="flex justify-end gap-1">
        <ConfirmDialog
          trigger={
            <Button variant="ghost" size="sm" disabled={pending}>
              <CheckCircle2 />
              Оплачен
            </Button>
          }
          title="Отметить оплату вручную?"
          description="Делайте это, только если увидели деньги на счёте: например, при оплате по ссылке банка."
          confirmLabel="Отметить оплату"
          onConfirm={() => notify(markPaid({ orderId }))}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Отменить заказ"
          disabled={pending}
          onClick={() => startTransition(async () => void (await notify(cancelOrder({ orderId }))))}
        >
          <Ban />
        </Button>
      </div>
    );
  }

  return <MoreHorizontal className="ml-auto size-4 text-muted-foreground/40" aria-hidden />;
}
