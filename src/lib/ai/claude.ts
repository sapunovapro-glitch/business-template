import "server-only";
import type { AiTool, AgentResult, ChatMessage } from "./types";

// Переходник к нейросети Claude (Anthropic API).
// Ключ — ANTHROPIC_API_KEY в .env, модель — AI_MODEL (по умолчанию быстрая и недорогая).
// Работает «с инструментами»: нейросеть сама решает, какой готовый запрос к сервису ей нужен
// (найти группу, посмотреть курсы), сервис выполняет его и возвращает ответ.

const API_URL = "https://api.anthropic.com/v1/messages";
const DEFAULT_MODEL = "claude-haiku-5-5";

type ContentBlock =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };

type ApiMessage = { role: "user" | "assistant"; content: string | ContentBlock[] };

export async function runClaude(options: {
  system: string;
  messages: ChatMessage[];
  tools: AiTool[];
  maxSteps?: number;
  maxTokens?: number;
}): Promise<AgentResult> {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) return { ok: false, error: "Нет ключа нейросети", usage: { input: 0, output: 0 } };

  const messages: ApiMessage[] = options.messages.map((m) => ({ role: m.role, content: m.text }));
  const usage = { input: 0, output: 0 };
  const toolCalls: { name: string; input: Record<string, unknown> }[] = [];

  for (let step = 0; step < (options.maxSteps ?? 6); step++) {
    let data: { content?: ContentBlock[]; stop_reason?: string; usage?: { input_tokens?: number; output_tokens?: number }; error?: { message?: string } };
    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model: process.env.AI_MODEL?.trim() || DEFAULT_MODEL,
          max_tokens: options.maxTokens ?? 1500,
          system: options.system,
          messages,
          ...(options.tools.length && {
            tools: options.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema })),
          }),
        }),
        signal: AbortSignal.timeout(60_000),
      });
      data = await response.json();
      if (!response.ok) {
        // Ключ в журнал не пишем
        console.error(`[ИИ] ошибка ${response.status}: ${data.error?.message ?? ""}`);
        return { ok: false, error: response.status === 401 ? "Нейросеть не приняла ключ" : "Нейросеть не ответила", usage };
      }
    } catch (error) {
      console.error("[ИИ] нет связи:", error instanceof Error ? error.message : error);
      return { ok: false, error: "Нейросеть не ответила", usage };
    }

    usage.input += data.usage?.input_tokens ?? 0;
    usage.output += data.usage?.output_tokens ?? 0;
    const content = data.content ?? [];
    messages.push({ role: "assistant", content });
    const uses = content.filter((b): b is Extract<ContentBlock, { type: "tool_use" }> => b.type === "tool_use");
    if (data.stop_reason !== "tool_use" || uses.length === 0) {
      const text = content
        .filter((b): b is Extract<ContentBlock, { type: "text" }> => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      return { ok: true, text, toolCalls, usage };
    }

    const results: ContentBlock[] = [];
    let finished = false;
    for (const use of uses) {
      const tool = options.tools.find((t) => t.name === use.name);
      let output: string;
      let isError = false;
      try {
        const result = tool ? await tool.run(use.input) : "Такого инструмента нет";
        output = typeof result === "string" ? result : JSON.stringify(result);
      } catch (error) {
        output = error instanceof Error ? error.message : "Ошибка";
        isError = true;
      }
      toolCalls.push({ name: use.name, input: use.input });
      if (tool?.final) finished = true;
      results.push({ type: "tool_result", tool_use_id: use.id, content: output, ...(isError && { is_error: true }) });
    }
    // Инструмент-«итог» (например, «предложить рассылку») завершает работу — дальше нейросеть не зовём
    if (finished) return { ok: true, text: "", toolCalls, usage };
    messages.push({ role: "user", content: results });
  }
  return { ok: false, error: "Нейросеть не справилась за отведённое число шагов", usage };
}
