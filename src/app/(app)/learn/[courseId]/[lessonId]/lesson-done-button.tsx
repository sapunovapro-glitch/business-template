"use client";
import { useTransition } from "react";
import { CheckCircle2, Circle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setLessonDone } from "../../actions";

export function LessonDoneButton({ lessonId, done }: { lessonId: string; done: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant={done ? "secondary" : "default"}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await setLessonDone({ lessonId, done: !done });
          if (result.ok) toast.success(result.message);
          else toast.error(result.error);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : done ? <CheckCircle2 /> : <Circle />}
      {done ? "Пройден" : "Отметить пройденным"}
    </Button>
  );
}
