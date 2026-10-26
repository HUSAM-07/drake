// OpenRouter client (OpenAI-compatible chat completions with tool calling).
// Uses only `fetch`, so it runs in Workers, Node and the browser.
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
  temperature?: number;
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

export interface OpenRouterOptions {
  apiKey: string;
  baseUrl?: string;
  appUrl?: string;
  appName?: string;
  fetch?: typeof fetch;
  maxRetries?: number;
  /** Per-request timeout (default 120s); a timed-out call is retried like a 5xx. */
  timeoutMs?: number;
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

export class OpenRouter implements LLM {
  private baseUrl: string;
  private f: typeof fetch;

  constructor(private opts: OpenRouterOptions) {
    this.baseUrl = (opts.baseUrl ?? "https://openrouter.ai/api/v1").replace(/\/$/, "");
    this.f = opts.fetch ?? ((...args) => fetch(...args));
  }

  async chat(req: ChatRequest): Promise<ChatResult> {
    const messages =
      req.cacheBreakpoints && needsExplicitCacheControl(req.model)
        ? withCacheBreakpoints(req.messages, req.cacheBreakpoints)
        : req.messages;

    const body: Record<string, unknown> = {
      model: req.model,
      messages,
      usage: { include: true },
    };
    if (req.tools && req.tools.length > 0) {
      body.tools = req.tools;
      body.tool_choice = req.toolChoice ?? "auto";
    }
    if (req.maxTokens) body.max_tokens = req.maxTokens;
    if (req.temperature !== undefined) body.temperature = req.temperature;
    if (req.responseFormat === "json") body.response_format = { type: "json_object" };

    const maxRetries = this.opts.maxRetries ?? 2;
    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await this.once(body, req.model);
      } catch (err) {
        lastErr = err;
        if (!(err instanceof LLMError) || !err.retryable || attempt === maxRetries) throw err;
        await new Promise((r) => setTimeout(r, 400 * 2 ** attempt + Math.random() * 200));
      }
    }
    throw lastErr;
  }

  private async once(body: Record<string, unknown>, model: string): Promise<ChatResult> {
    let res: Response;
    try {
      res = await this.post(body);
    } catch (err) {
      // A hung or dropped connection: retry it rather than wait out the step's own timeout.
      const name = (err as Error).name;
      if (name === "TimeoutError" || name === "AbortError" || err instanceof TypeError) throw new LLMError(`OpenRouter request failed: ${(err as Error).message}`, 504, true);
      throw err;
    }
    return this.parse(res, model);
  }

  private post(body: Record<string, unknown>): Promise<Response> {
    return this.f(`${this.baseUrl}/chat/completions`, {
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 120_000),
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.opts.apiKey}`,
        "HTTP-Referer": this.opts.appUrl ?? "https://app.shipwith.si",
        "X-Title": this.opts.appName ?? "shipwith",
      },
      body: JSON.stringify(body),
    });
  }

  private async parse(res: Response, model: string): Promise<ChatResult> {
    const text = await res.text();
    if (!res.ok) {
      const retryable = res.status === 429 || res.status >= 500;
      throw new LLMError(`OpenRouter ${res.status}: ${text.slice(0, 500)}`, res.status, retryable);
    }
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      throw new LLMError(`OpenRouter returned non-JSON: ${text.slice(0, 200)}`, 502, true);
    }
    if (json.error) {
      const code = Number(json.error.code) || 502;
      throw new LLMError(`OpenRouter error: ${json.error.message ?? "unknown"}`, code, code >= 500 || code === 429);
    }
    const choice = json.choices?.[0];
    if (!choice) throw new LLMError("OpenRouter returned no choices", 502, true);
    const msg = choice.message ?? {};
    const toolCalls: ToolCall[] = (msg.tool_calls ?? []).map((tc: any, i: number) => ({
      id: tc.id || `call_${i}_${Date.now().toString(36)}`,
      type: "function" as const,
      function: { name: tc.function?.name ?? "", arguments: tc.function?.arguments || "{}" },
    }));
    const u = json.usage ?? {};
    return {
      content: typeof msg.content === "string" ? msg.content : "",
      toolCalls,
      finishReason: choice.finish_reason ?? "stop",
      model: json.model ?? model,
      usage: {
        promptTokens: u.prompt_tokens ?? 0,
        completionTokens: u.completion_tokens ?? 0,
        cachedTokens: u.prompt_tokens_details?.cached_tokens ?? 0,
        cost: typeof u.cost === "number" ? u.cost : 0,
      },
    };
  }
}
