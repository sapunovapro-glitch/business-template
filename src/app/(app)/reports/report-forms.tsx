"use client";
import { useState, useTransition } from "react";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveReportSettings, sendReportNow } from "./actions";

type Settings = { enabled: boolean; dailyTime: string; weekly: boolean; managersToo: boolean; metrics: string[] };

function Check({ name, label, defaultChecked, value }: { name: string; label: string; defaultChecked: boolean; value?: string }) {
  const id = `report-${name}-${value ?? ""}`;
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-sm">
      <input id={id} name={name} value={value ?? "on"} type="checkbox" defaultChecked={defaultChecked} className="size-4 accent-primary" />
      {label}
    </label>
  );
}

export function ReportSettingsForm({ settings, metrics }: { settings: Settings; metrics: Record<string, string> }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data = {
      enabled: form.get("enabled"),
      dailyTime: form.get("dailyTime"),
      weekly: form.get("weekly"),
      managersToo: form.get("managersToo"),
      metrics: form.getAll("metrics"),
    };
    startTransition(async () => {
      const result = await saveReportSettings(data);
      setErrors(result.ok ? {} : (result.fieldErrors ?? {}));
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-5">
      <Check name="enabled" label="Присылать сводку каждое утро" defaultChecked={settings.enabled} />
      <FormField label="Во сколько (по времени школы)" htmlFor="report-time" error={errors.dailyTime}>
        <Input id="report-time" name="dailyTime" type="time" defaultValue={settings.dailyTime} className="w-32" required />
      </FormField>
      <div className="grid gap-2">
        <p className="text-sm font-medium">Показатели</p>
        {Object.entries(metrics).map(([key, label]) => (
          <Check key={key} name="metrics" value={key} label={label} defaultChecked={settings.metrics.includes(key)} />
        ))}
        {errors.metrics && <p className="text-sm text-destructive">{errors.metrics}</p>}
      </div>
      <Check name="weekly" label="По понедельникам — отчёт за неделю со сравнением" defaultChecked={settings.weekly} />
      <Check name="managersToo" label="Присылать кураторам (без оплат и выручки)" defaultChecked={settings.managersToo} />
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending && <Loader2 className="animate-spin" />}
        Сохранить
      </Button>
    </form>
  );
}

export function SendNowButtons() {
  const [pending, startTransition] = useTransition();
  const send = (kind: "daily" | "weekly") =>
    startTransition(async () => {
      const result = await sendReportNow({ kind });
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    });
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={pending} onClick={() => send("daily")}>
        {pending ? <Loader2 className="animate-spin" /> : <Send />}
        Сводка сейчас
      </Button>
      <Button variant="outline" disabled={pending} onClick={() => send("weekly")}>
        <Send />
        Отчёт за неделю
      </Button>
    </div>
  );
}
