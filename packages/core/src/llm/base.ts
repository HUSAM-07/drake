// What every model client implements: one non-streaming chat call with tool calling, in the
// OpenAI message format the harness speaks. Clients: openai-compatible.ts (OpenRouter, OpenAI, xAI,
// a LiteLLM proxy) and anthropic.ts (Anthropic's Messages API).
import type { ChatMessage, ContentPart, ToolCall, Usage } from "../types";

export interface ToolSchema {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  tools?: ToolSchema[];
  toolChoice?: "auto" | "none" | "required";
  maxTokens?: number;
  /** A preference, not a guarantee: providers or models that don't take it send the default. */
  temperature?: number;
  /** How hard to think: "low" for quick, structured calls (classifiers, gates). Claude 4.6+ only. */
  effort?: "low" | "medium" | "high";
  responseFormat?: "json";
  /** Mark cache breakpoints (Anthropic models need explicit cache_control). */
  cacheBreakpoints?: number[];
}

export interface ChatResult {
  content: string;
  toolCalls: ToolCall[];
  finishReason: string;
  usage: Usage;
  model: string;
}

export interface LLM {
  chat(req: ChatRequest): Promise<ChatResult>;
}

export class LLMError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryable: boolean,
  ) {
    super(message);
    this.name = "LLMError";
  }
}

/** OpenRouter model ids whose provider needs explicit cache_control (OpenAI and others cache on their own). */
export function needsExplicitCacheControl(model: string): boolean {
  return model.startsWith("anthropic/") || model.startsWith("google/gemini");
}

/** Apply cache_control to the given message indices (system prompt, last stable message). */
export function withCacheBreakpoints(messages: ChatMessage[], indices: number[]): ChatMessage[] {
  const set = new Set(indices.filter((i) => i >= 0 && i < messages.length));
  return messages.map((m, i) => {
    if (!set.has(i) || m.content == null || m.role === "tool") return m;
    const parts: ContentPart[] =
      typeof m.content === "string" ? [{ type: "text", text: m.content }] : [...m.content];
    if (parts.length === 0) return m;
    const last = parts[parts.length - 1];
    parts[parts.length - 1] = { ...last, cache_control: { type: "ephemeral" } };
    return { ...m, content: parts };
  });
}

