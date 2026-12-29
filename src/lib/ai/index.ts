import "server-only";
import { db } from "@/lib/db";
import { runClaude } from "./claude";
import type { AgentResult, AiTool, ChatMessage } from "./types";

// Нейросеть в сервисе (модуль автоматизации, урок 3).
// Какая нейросеть работает — решает AI_PROVIDER в .env:
//   claude — Claude (Anthropic), ключ ANTHROPIC_API_KEY
//   demo   — «учебный ИИ»: простые правила без нейросети и без денег. Включается сам, пока ключа нет
// Чтобы подключить другую нейросеть (YandexGPT, GigaChat), напишите переходник по образцу claude.ts
// и добавьте его в runAgent ниже.
// На рабочем сервере без ключа учебного ИИ нет — ИИ просто выключен.

export type AiMode = "claude" | "demo" | "off";

export function aiMode(): AiMode {
  const provider = process.env.AI_PROVIDER?.trim();
  if (provider === "demo") return "demo";
  if (process.env.ANTHROPIC_API_KEY?.trim()) return "claude";
  return process.env.NODE_ENV === "production" ? "off" : "demo";
}

export function aiModeLabel(): string {
  return { claude: "Claude", demo: "учебный ИИ (без нейросети)", off: "выключен" }[aiMode()];
}

// Защита от неожиданных расходов: не больше AI_MONTHLY_LIMIT запросов в месяц (по умолчанию 1000)
async function overLimit(): Promise<boolean> {
  const limit = Number(process.env.AI_MONTHLY_LIMIT || 1000);
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const used = await db.aiRequest.count({ where: { createdAt: { gte: monthStart }, provider: { not: "demo" } } });
  return used >= limit;
}

/**
 * Одна задача для нейросети. demo — как ту же задачу решает учебный ИИ.
 * Каждый запрос записывается в журнал (без текстов): кто, зачем, сколько слов ушло.
 */
export async function runAgent(options: {
  purpose: string;
  userId?: string | null;
  system: string;
  messages: ChatMessage[];
  tools: AiTool[];
  demo: () => Promise<AgentResult>;
  maxTokens?: number;
}): Promise<AgentResult> {
  const mode = aiMode();
  if (mode === "off") return { ok: false, error: "ИИ не подключён: нет ключа нейросети в настройках", usage: { input: 0, output: 0 } };
  if (mode === "claude" && (await overLimit())) {
    return { ok: false, error: "Месячный лимит запросов к нейросети исчерпан (AI_MONTHLY_LIMIT)", usage: { input: 0, output: 0 } };
  }
  const result = mode === "claude" ? await runClaude(options) : await options.demo();
  await db.aiRequest
    .create({
      data: {
        userId: options.userId ?? null,
        purpose: options.purpose,
        provider: mode,
        inputTokens: result.usage.input,
        outputTokens: result.usage.output,
        ok: result.ok,
      },
    })
    .catch((error) => console.error("[ИИ] журнал не записан", error instanceof Error ? error.message : error));
  return result;
}

export type { AiTool, AgentResult, ChatMessage } from "./types";
