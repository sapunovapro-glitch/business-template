"use client";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { deleteCourse } from "./actions";

export function DeleteCourseButton({ id, title }: { id: string; title: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label="Удалить курс">
          <Trash2 />
        </Button>
      }
      title={`Удалить курс «${title}»?`}
      description="Курс пропадёт из списка. Это действие нельзя отменить."
      onConfirm={async () => {
        const result = await deleteCourse({ id });
        if (result.ok) {
          toast.success(result.message);
          return true;
        }
        toast.error(result.error);
        return false;
      }}
    />
  );
}
