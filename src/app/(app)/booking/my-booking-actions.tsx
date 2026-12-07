"use client";
import { useTransition } from "react";
import { CreditCard, X } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { cancelMyBooking, payBooking } from "./actions";

export function MyBookingActions({ bookingId, canPay, canCancel }: { bookingId: string; canPay: boolean; canCancel: boolean }) {
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex justify-end gap-1">
      {canPay && (
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await payBooking({ bookingId });
              if (result.ok && result.data) window.location.href = result.data.url;
              else if (!result.ok) toast.error(result.error);
            })
          }
        >
          <CreditCard />
          Оплатить
        </Button>
      )}
      {canCancel && (
        <ConfirmDialog
          trigger={
            <Button variant="ghost" size="sm" disabled={pending}>
              <X />
              Отменить
            </Button>
          }
          title="Отменить запись?"
          description="Время освободится, и его смогут занять другие. Если вы уже оплатили — школа свяжется с вами насчёт возврата."
          confirmLabel="Отменить запись"
          onConfirm={async () => {
            const result = await cancelMyBooking({ bookingId });
            if (result.ok) {
              toast.success(result.message);
              return true;
            }
            toast.error(result.error);
            return false;
          }}
        />
      )}
    </div>
  );
}
