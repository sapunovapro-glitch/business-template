"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { answerQuestion } from "@/lib/support";
import { checkPermission } from "@/lib/session";
import { unexpectedError, validationFailed, type ActionResult } from "@/lib/action-result";

// Ответ ученику из раздела «Вопросы учеников» (модуль автоматизации, урок 5)

const schema = z.object({
  id: z.string().min(1).max(50),
  answer: z.string().trim().min(1, "Напишите ответ").max(3000, "Не длиннее 3000 символов"),
});

export async function answerStudentQuestion(input: unknown): Promise<ActionResult> {
  const access = await checkPermission("questions.view");
  if (!access.ok) return access;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return validationFailed(parsed.error);
  try {
    const result = await answerQuestion(parsed.data.id, access.user.id, parsed.data.answer);
    if (!result.ok) return { ok: false, error: result.error };
    revalidatePath("/questions");
    return {
      ok: true,
      message: result.delivered ? "Ответ отправлен ученику в Telegram и в личный кабинет" : "Ответ сохранён — ученик увидит его в личном кабинете",
    };
  } catch (error) {
    return unexpectedError("questions.answer", error);
  }
}
