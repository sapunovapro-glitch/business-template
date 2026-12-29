"use client";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { answerStudentQuestion } from "./actions";

export function AnswerForm({ id }: { id: string }) {
  const [error, setError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();
  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    startTransition(async () => {
      const result = await answerStudentQuestion({ ...data, id });
      setError(result.ok ? undefined : result.fieldErrors?.answer);
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    });
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      <FormField label="Ответ ученику" htmlFor={`answer-${id}`} error={error}>
        <Textarea id={`answer-${id}`} name="answer" rows={4} maxLength={3000} required />
      </FormField>
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending && <Loader2 className="animate-spin" />}
        Ответить
      </Button>
    </form>
  );
}
