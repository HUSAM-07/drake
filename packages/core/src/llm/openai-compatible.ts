// A client for any OpenAI-compatible chat completions API: OpenRouter, OpenAI, xAI and a LiteLLM
// proxy all speak it. Uses only `fetch`, so it runs in Workers, Node and the browser.
import type { ToolCall } from "../types";
import { LLMError, withCacheBreakpoints, type ChatRequest, type ChatResult, type LLM } from "./base";
import { claudeVersion, takesSampling } from "./anthropic";

export interface OpenAICompatibleOptions {
  apiKey: string;
  baseUrl: string;
  /** Names the provider in errors ("OpenAI 401: …"). */
  name: string;
  /** Extra request headers (OpenRouter's attribution). */
  headers?: Record<string, string>;
  /** Extra body fields on every request (OpenRouter's usage accounting). */
  body?: Record<string, unknown>;
  /** Whether a model needs explicit cache_control marks; most providers cache on their own. */
  explicitCache?: (model: string) => boolean;
  fetch?: typeof fetch;
  maxRetries?: number;
  /** Per-request timeout (default 120s); a timed-out call is retried like a 5xx. */
  timeoutMs?: number;
}

export class OpenAICompatible implements LLM {
  protected baseUrl: string;
  private f: typeof fetch;

  constructor(protected options: OpenAICompatibleOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.f = options.fetch ?? ((...args) => fetch(...args));
  }

  async chat(req: ChatRequest): Promise<ChatResult> {
    const messages = req.cacheBreakpoints && this.options.explicitCache?.(req.model) ? withCacheBreakpoints(req.messages, req.cacheBreakpoints) : req.messages;

    const body: Record<string, unknown> = { model: req.model, messages, ...this.options.body };
    if (req.tools && req.tools.length > 0) {
      body.tools = req.tools;
      body.tool_choice = req.toolChoice ?? "auto";
    }
    if (req.maxTokens) body.max_tokens = req.maxTokens;
    // Claude 4.7+ behind a gateway (OpenRouter, LiteLLM) rejects non-default sampling too.
    if (req.temperature !== undefined && (claudeVersion(req.model) === null || takesSampling(req.model))) body.temperature = req.temperature;
    if (req.responseFormat === "json") body.response_format = { type: "json_object" };

    const maxRetries = this.options.maxRetries ?? 2;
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
    const name = this.options.name;
    let res: Response;
    try {
      res = await this.f(`${this.baseUrl}/chat/completions`, {
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 120_000),
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.options.apiKey}`, ...this.options.headers },
        body: JSON.stringify(body),
      });
    } catch (err) {
      // A hung or dropped connection: retry it rather than wait out the step's own timeout.
      const e = (err as Error).name;
      if (e === "TimeoutError" || e === "AbortError" || err instanceof TypeError) throw new LLMError(`${name} request failed: ${(err as Error).message}`, 504, true);
      throw err;
    }
    const text = await res.text();
    if (!res.ok) throw new LLMError(`${name} ${res.status}: ${text.slice(0, 500)}`, res.status, res.status === 429 || res.status >= 500);
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      throw new LLMError(`${name} returned non-JSON: ${text.slice(0, 200)}`, 502, true);
    }
    if (json.error) {
      const code = Number(json.error.code) || 502;
      throw new LLMError(`${name} error: ${json.error.message ?? "unknown"}`, code, code >= 500 || code === 429);
    }
    const choice = json.choices?.[0];
    if (!choice) throw new LLMError(`${name} returned no choices`, 502, true);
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
        // OpenRouter reports cost; other providers don't, and the server prices those calls.
        cost: typeof u.cost === "number" ? u.cost : 0,
      },
    };
  }
}
