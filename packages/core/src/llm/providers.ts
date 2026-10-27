// Where a bot's model calls go. OpenRouter is the default (any model, one key); the others are the
// providers people already pay: Anthropic, OpenAI and xAI directly, or their own LiteLLM proxy.
// Each account brings its own key, stored encrypted on the server.
import { isSubscriptionProvider, type ProviderId, type SubscriptionProviderId, type Usage } from "../types";
import { Anthropic } from "./anthropic";
import type { LLM } from "./base";
import { OpenAICompatible } from "./openai-compatible";
import { OpenRouter } from "./openrouter";

/** API providers: an account's own key (everything but the subscriptions). */
export type ApiProviderId = Exclude<ProviderId, SubscriptionProviderId>;

export interface ProviderInfo {
  id: ApiProviderId;
  label: string;
  /** What the key looks like, for the paste field. */
  keyHint: string;
  /** Where people get a key. */
  keyUrl: string;
  /** Default models when a bot names none: `main` for the conversation, `fast` for the cheap
   * calls (the wake gate, memory compaction, auto-review). Null: the user's proxy decides. */
  models: { main: string; fast: string } | null;
}

export const PROVIDERS: Record<ApiProviderId, ProviderInfo> = {
  openrouter: { id: "openrouter", label: "OpenRouter", keyHint: "sk-or-v1-…", keyUrl: "https://openrouter.ai/keys", models: null },
  anthropic: { id: "anthropic", label: "Anthropic", keyHint: "sk-ant-…", keyUrl: "https://platform.claude.com/settings/keys", models: { main: "claude-sonnet-5-5", fast: "claude-haiku-5-5" } },
  openai: { id: "openai", label: "OpenAI", keyHint: "sk-…", keyUrl: "https://platform.openai.com/api-keys", models: { main: "gpt-5.6-terra", fast: "gpt-5.6-luna" } },
  xai: { id: "xai", label: "xAI", keyHint: "xai-…", keyUrl: "https://console.x.ai", models: { main: "grok-4.7", fast: "grok-4.7" } },
  litellm: { id: "litellm", label: "LiteLLM", keyHint: "sk-… (your proxy's key)", keyUrl: "https://docs.litellm.ai/docs/proxy/virtual_keys", models: null },
};

export const API_PROVIDERS = Object.keys(PROVIDERS) as ApiProviderId[];
export const isApiProvider = (p: unknown): p is ApiProviderId => typeof p === "string" && p in PROVIDERS;
/** Any provider a bot can be on: an API key, or a plan run in the user's own agent. */
export const isModelProvider = (p: unknown): p is ProviderId => isApiProvider(p) || isSubscriptionProvider(p);

export interface ProviderCredentials {
  apiKey: string;
  /** LiteLLM: the proxy's base URL. OpenRouter/tests: an override. */
  baseUrl?: string;
}

/** The OpenAI-compatible base for each provider (Anthropic has its own client). */
const BASES: Record<Exclude<ApiProviderId, "anthropic" | "litellm">, string> = {
  openrouter: "https://openrouter.ai/api/v1",
  openai: "https://api.openai.com/v1",
  xai: "https://api.x.ai/v1",
};

/** LiteLLM's OpenAI-compatible routes live under /v1 on the proxy. */
export const litellmBase = (url: string) => {
  const u = url.replace(/\/+$/, "");
  return /\/v1$/.test(u) ? u : `${u}/v1`;
};

export function createLLM(provider: ApiProviderId, creds: ProviderCredentials, opts: { fetch?: typeof fetch; appUrl?: string } = {}): LLM {
  const { apiKey, baseUrl } = creds;
  switch (provider) {
    case "openrouter":
      return new OpenRouter({ apiKey, baseUrl: baseUrl ?? BASES.openrouter, appUrl: opts.appUrl, appName: "shipwith", fetch: opts.fetch });
    case "anthropic":
      return new Anthropic({ apiKey, baseUrl, fetch: opts.fetch });
    case "litellm":
      // The proxy forwards cache_control to Claude and Gemini models.
      return new OpenAICompatible({ apiKey, baseUrl: litellmBase(baseUrl ?? ""), name: "LiteLLM", explicitCache: (m) => /claude|gemini/i.test(m), fetch: opts.fetch });
    default:
      return new OpenAICompatible({ apiKey, baseUrl: baseUrl ?? BASES[provider], name: PROVIDERS[provider].label, fetch: opts.fetch });
  }
}

/**
 * Why a LiteLLM URL can't be used, or null if it can: it must be https on a public hostname. The
 * server calls it with the account's key, so it can't point at a private address.
 */
export function proxyUrlProblem(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "That isn't a URL.";
  }
  if (u.protocol !== "https:") return "The proxy must be served over https.";
  if (u.username || u.password) return "Put the key in the key field, not the URL.";
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".")) return "The proxy must be on a public hostname.";
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) return "Use the proxy's hostname, not an IP address.";
  return null;
}

// ---------------------------------------------------------------- pricing

/**
 * The OpenRouter catalogue id for a direct provider's model, to price the call from OpenRouter's
 * published per-token rates: "claude-sonnet-5-5" → "anthropic/claude-sonnet-5.5",
 * "gpt-5.6-terra" → "openai/gpt-5.6-terra". Null when there's no sure match (a LiteLLM alias).
 */
export function catalogueId(provider: ApiProviderId, model: string): string | null {
  const m = model.trim();
  if (!m) return null;
  if (provider === "openrouter") return m;
  if (provider === "anthropic") {
    // Drop a date snapshot suffix, then turn the version's dashes into a dot ("5-5" → "5.5").
    const base = m.replace(/-\d{8}$/, "").replace(/-(\d+)-(\d+)$/, "-$1.$2");
    return `anthropic/${base}`;
  }
  if (provider === "openai") return `openai/${m}`;
  if (provider === "xai") return `x-ai/${m}`;
  // A LiteLLM model named like an OpenRouter id ("anthropic/claude-…") can be priced; aliases can't.
  return m.includes("/") ? m : null;
}

/** Per-token rates in USD, as OpenRouter publishes them. */
export interface Price {
  prompt: number;
  completion: number;
  /** Cached input, when the provider discounts it. */
  cacheRead?: number;
}

/** A call's cost from its usage and the model's rates. */
export function priceUsage(u: Usage, p: Price): number {
  const fresh = Math.max(0, u.promptTokens - u.cachedTokens);
  return fresh * p.prompt + u.cachedTokens * (p.cacheRead ?? p.prompt) + u.completionTokens * p.completion;
}
