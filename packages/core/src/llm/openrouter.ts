// OpenRouter: the default provider, any model on one key. An OpenAI-compatible client plus
// OpenRouter's attribution headers and its usage accounting (it reports each call's cost).
import { needsExplicitCacheControl } from "./base";
import { OpenAICompatible } from "./openai-compatible";

export * from "./base";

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

export class OpenRouter extends OpenAICompatible {
  constructor(opts: OpenRouterOptions) {
    super({
      apiKey: opts.apiKey,
      baseUrl: opts.baseUrl ?? "https://openrouter.ai/api/v1",
      name: "OpenRouter",
      headers: { "HTTP-Referer": opts.appUrl ?? "https://app.shipwith.si", "X-Title": opts.appName ?? "shipwith" },
      body: { usage: { include: true } },
      explicitCache: needsExplicitCacheControl,
      fetch: opts.fetch,
      maxRetries: opts.maxRetries,
      timeoutMs: opts.timeoutMs,
    });
  }
}
