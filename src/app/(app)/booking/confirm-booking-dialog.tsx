"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createBooking } from "./actions";

// Подтверждение записи: комментарий и согласие на обработку персональных данных.
export function ConfirmBookingDialog({
  typeId,
  startsAt,
  timeLabel,
  summary,
  priceLabel,
}: {
  typeId: string;
  startsAt: string;
  timeLabel: string;
  summary: string;
  priceLabel: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const comment = String(new FormData(event.currentTarget).get("comment") ?? "");
    startTransition(async () => {
      const result = await createBooking({ typeId, startsAt, comment, consent });
      if (!result.ok) {
        toast.error(result.error);
        router.refresh();
        return;
      }
      setOpen(false);
      if (result.data?.url) {
        window.location.href = result.data.url;
      } else {
        toast.success(result.message ?? "Вы записаны");
        router.push("/booking");
        router.refresh();
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" className="tabular-nums" />}>{timeLabel}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Подтвердите запись</DialogTitle>
          <DialogDescription>
            {summary}. {priceLabel}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4">
          <FormField label="Комментарий для эксперта" htmlFor="booking-comment" hint="Необязательно: о чём хотите поговорить">
            <Textarea id="booking-comment" name="comment" maxLength={500} rows={3} />
          </FormField>
          <div className="flex items-start gap-2">
            <input
              id="booking-consent"
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 size-4 accent-primary"
            />
            <Label htmlFor="booking-consent" className="leading-snug font-normal">
              Согласен на обработку персональных данных для записи на консультацию по{" "}
              <a href="/privacy" target="_blank" className="underline underline-offset-4">
                политике
              </a>
            </Label>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending || !consent}>
              {pending && <Loader2 className="animate-spin" />}
              Записаться
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
