// Общие типы для работы с нейросетью (модуль автоматизации, урок 3)

export type ChatMessage = { role: "user" | "assistant"; text: string };

/**
 * Инструмент — готовый запрос к сервису, который нейросеть может попросить выполнить.
 * Нейросеть видит только название, описание и что передать. Сам запрос выполняет сервис —
 * и только то, что разрешено. final — инструмент-итог: после него работа закончена.
 */
export type AiTool = {
  name: string;
  description: string;
  inputSchema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
  run: (input: Record<string, unknown>) => Promise<unknown>;
  final?: boolean;
};

export type AgentResult =
  | { ok: true; text: string; toolCalls: { name: string; input: Record<string, unknown> }[]; usage: { input: number; output: number } }
  | { ok: false; error: string; usage: { input: number; output: number } };
