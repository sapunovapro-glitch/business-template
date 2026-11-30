"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_SIZE } from "@/lib/config";

export function UploadButton() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);

  async function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_UPLOAD_SIZE) {
      toast.error(`Файл больше ${Math.round(MAX_UPLOAD_SIZE / 1024 / 1024)} МБ`);
      return;
    }

    setPending(true);
    const form = new FormData();
    form.append("file", file);
    try {
      const response = await fetch("/api/files", { method: "POST", body: form });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error(body.error ?? "Не удалось загрузить файл");
        return;
      }
      toast.success("Файл загружен");
      router.refresh();
    } catch {
      toast.error("Нет связи с сервером");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={Object.keys(ALLOWED_UPLOAD_TYPES).join(",")}
        onChange={onChange}
        data-testid="file-input"
      />
      <Button onClick={() => inputRef.current?.click()} disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <Upload />}
        Загрузить файл
      </Button>
    </>
  );
}
