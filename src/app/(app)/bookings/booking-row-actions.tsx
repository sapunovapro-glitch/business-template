"use client";
import { useState, useTransition } from "react";
import { CalendarClock, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { cancelBooking, rescheduleBooking, slotsForReschedule } from "./actions";


export function BookingRowActions({ bookingId, timeZone }: { bookingId: string; timeZone: string }) {
  const [open, setOpen] = useState(false);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [pending, startTransition] = useTransition();
  const format = new Intl.DateTimeFormat("ru-RU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  });

  function openReschedule() {
    setOpen(true);
    setSlots(null);
    startTransition(async () => {
      const result = await slotsForReschedule({ bookingId });
      if (result.ok && result.data) setSlots(result.data.slots);
      else if (!result.ok) toast.error(result.error);
    });
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const startsAt = String(new FormData(event.currentTarget).get("startsAt") ?? "");
    startTransition(async () => {
      const result = await rescheduleBooking({ bookingId, startsAt });
      if (result.ok) {
        toast.success(result.message);
        setOpen(false);
      } else toast.error(result.error);
    });
  }

  return (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" size="sm" onClick={openReschedule} disabled={pending}>
        <CalendarClock />
        Перенести
      </Button>
      <ConfirmDialog
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label="Отменить запись">
            <X />
          </Button>
        }
        title="Отменить запись?"
        description="Время освободится. Предупредите ученика, а если он уже оплатил — сделайте возврат в разделе «Оплаты»."
        confirmLabel="Отменить запись"
        onConfirm={async () => {
          const result = await cancelBooking({ bookingId });
          if (result.ok) {
            toast.success(result.message);
            return true;
          }
          toast.error(result.error);
          return false;
        }}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Перенести запись</DialogTitle>
            <DialogDescription>Показано только свободное время в рабочие часы.</DialogDescription>
          </DialogHeader>
          {slots === null ? (
            <Loader2 className="mx-auto animate-spin" />
          ) : slots.length === 0 ? (
            <p className="text-sm text-muted-foreground">Свободного времени на ближайшие две недели нет.</p>
          ) : (
            <form onSubmit={onSubmit} className="grid gap-4">
              <FormField label="Новое время" htmlFor={`reschedule-${bookingId}`}>
                <NativeSelect id={`reschedule-${bookingId}`} name="startsAt">
                  {slots.map((s) => (
                    <option key={s} value={s}>
                      {format.format(new Date(s))}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
              <DialogFooter>
                <Button type="submit" disabled={pending}>
                  {pending && <Loader2 className="animate-spin" />}
                  Перенести
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
