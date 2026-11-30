"use client";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { deleteFile } from "./actions";

export function DeleteFileButton({ fileId, fileName }: { fileId: string; fileName: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label="Удалить">
          <Trash2 />
        </Button>
      }
      title="Удалить файл?"
      description={`Файл «${fileName}» будет удалён без возможности восстановления.`}
      onConfirm={async () => {
        const result = await deleteFile({ fileId });
        if (result.ok) toast.success(result.message);
        else toast.error(result.error);
        return result.ok;
      }}
    />
  );
}
