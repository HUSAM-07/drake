// Model providers an account can bring a key for: OpenRouter (connectors/openrouter.ts, with its
// OAuth flow and shared-key allowlist) plus Anthropic, OpenAI and xAI directly, or the account's own
// LiteLLM proxy. Keys are stored encrypted as the "llm:<provider>" connector; bots read them through
// resolveLLM, never the browser.
import { PROVIDERS, catalogueId, createLLM, litellmBase, priceUsage, proxyUrlProblem, type ApiProviderId, type ChatRequest, type LLM, type Price, type ProviderCredentials } from "@shipwith/core";
import type { Env } from "../env";
import { getOpenRouterKey, resolveOpenRouterKey, sharedKeyAllowed } from "./openrouter";
import { getConnector, putConnector } from "./store";

const kind = (p: ApiProviderId) => `llm:${p}`;

/** Each provider's API base; the *_API_BASE vars point tests at the fixture. */
function baseFor(env: Env, p: Exclude<ApiProviderId, "litellm">): string {
  if (p === "openrouter") return env.OPENROUTER_BASE_URL;
  if (p === "anthropic") return env.ANTHROPIC_API_BASE ?? "https://api.anthropic.com";
  if (p === "openai") return env.OPENAI_API_BASE ?? "https://api.openai.com/v1";
  return env.XAI_API_BASE ?? "https://api.x.ai/v1";
}

/** Why a LiteLLM URL can't be used, or null. PROXY_URL_ALLOW (local tests only) lists exempt prefixes. */
export function proxyProblem(env: Env, url: string): string | null {
  const allow = (env.PROXY_URL_ALLOW ?? "").split(",").filter(Boolean);
  return allow.some((p) => url.startsWith(p)) ? null : proxyUrlProblem(url);
}

/** The credentials a bot on `provider` would use, or null when the account has none. */
export async function providerCredentials(env: Env, accountId: string, provider: ApiProviderId): Promise<ProviderCredentials | null> {
  if (provider === "openrouter") {
    const key = await resolveOpenRouterKey(env, accountId);
    return key ? { apiKey: key, baseUrl: env.OPENROUTER_BASE_URL } : null;
  }
  const c = await getConnector<{ key: string; baseUrl?: string }>(env, accountId, kind(provider));
  if (!c?.config.key) return null;
  if (provider === "litellm") return c.config.baseUrl ? { apiKey: c.config.key, baseUrl: c.config.baseUrl } : null;
  return { apiKey: c.config.key, baseUrl: baseFor(env, provider) };
}

/**
 * The models a key can use, which doubles as the key check: null when the provider rejects the
 * key, a list otherwise (chat models only, where the provider says).
 */
export async function listModels(env: Env, provider: ApiProviderId, creds: ProviderCredentials): Promise<string[] | null> {
  const anthropic = provider === "anthropic";
  const base = provider === "litellm" ? litellmBase(creds.baseUrl ?? "") : (creds.baseUrl ?? baseFor(env, provider)).replace(/\/$/, "");
  const url = anthropic ? `${base}/v1/models?limit=100` : `${base}/models`;
  const headers: Record<string, string> = anthropic ? { "x-api-key": creds.apiKey, "anthropic-version": "2023-06-01" } : { authorization: `Bearer ${creds.apiKey}` };
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new Error(`${PROVIDERS[provider].label} returned ${res.status}`);
  const json = (await res.json()) as { data?: { id: string }[] };
  const ids = (json.data ?? []).map((m) => m.id).filter((id) => typeof id === "string");
  // OpenAI's list includes embeddings, audio and image models; keep the chat ones.
  const chat = provider === "openai" ? ids.filter((id) => /^(gpt|o\d|chatgpt)/.test(id) && !/(audio|realtime|transcribe|tts|image|search)/.test(id)) : ids;
  return chat.sort();
}

export interface ProviderStatus {
  connected: boolean;
  /** OpenRouter only: the server's key covers this account. */
  sharedKey?: boolean;
  last4?: string | null;
  /** LiteLLM: the proxy's host. */
  host?: string | null;
  /** Claude plan: the runner that would answer, the Claude account signed in there, and whether its CLI needs updating. */
  runner?: string | null;
  account?: string | null;
  update?: boolean;
}

export async function providerStatuses(env: Env, account: { id: string; email: string }): Promise<Record<ApiProviderId, ProviderStatus>> {
  const or = await getOpenRouterKey(env, account.id);
  const shared = sharedKeyAllowed(env, account.email);
  const rows = await env.DB.prepare(`SELECT kind, public FROM connectors WHERE account_id = ? AND kind LIKE 'llm:%'`).bind(account.id).all<{ kind: string; public: string }>();
  const pub = new Map((rows.results ?? []).map((r) => [r.kind.slice(4), JSON.parse(r.public || "{}") as { last4?: string; host?: string }]));
  const out = { openrouter: { connected: !!or || shared, sharedKey: shared, last4: (or?.public.last4 as string | undefined) ?? null } } as Record<ApiProviderId, ProviderStatus>;
  for (const p of ["anthropic", "openai", "xai", "litellm"] as const) {
    const pb = pub.get(p);
    out[p] = { connected: !!pb, last4: pb?.last4 ?? null, ...(p === "litellm" ? { host: pb?.host ?? null } : {}) };
  }
  return out;
}

export async function saveProviderKey(env: Env, accountId: string, provider: Exclude<ApiProviderId, "openrouter">, creds: ProviderCredentials): Promise<ProviderStatus> {
  const pub = { last4: creds.apiKey.slice(-4), ...(provider === "litellm" && creds.baseUrl ? { host: new URL(creds.baseUrl).host } : {}) };
  await putConnector(env, accountId, kind(provider), { key: creds.apiKey, ...(creds.baseUrl && provider === "litellm" ? { baseUrl: creds.baseUrl } : {}) }, pub);
  return { connected: true, ...pub };
}

export async function removeProviderKey(env: Env, accountId: string, provider: Exclude<ApiProviderId, "openrouter">): Promise<void> {
  await env.DB.prepare(`DELETE FROM connectors WHERE account_id = ? AND kind = ?`).bind(accountId, kind(provider)).run();
}

/** What a bot says when its provider has no key. */
export function noProviderKeyMessage(env: Env, provider: ApiProviderId): string {
  const where = `${env.PUBLIC_URL.replace(/\/$/, "")}/app/settings/marketplace/${provider}`;
  return provider === "openrouter" ? `No OpenRouter key connected. Connect yours in one click: ${where}` : `No ${PROVIDERS[provider].label} key connected. Add yours here: ${where}`;
}

/** What a bot on a plan says when its background work has no API provider to run on. */
export function noBackgroundKeyMessage(env: Env): string {
  const where = `${env.PUBLIC_URL.replace(/\/$/, "")}/app/settings/marketplace/openrouter`;
  return `This bot answers your messages on your Claude plan, but routines, heartbeats and webhooks run on an API provider. Connect one (OpenRouter, Anthropic, OpenAI…): ${where}`;
}

/**
 * The API provider a bot on a plan uses for everything but chat: the one it names, else the
 * account's first connected one (OpenRouter first). Null when the account has none.
 */
export async function backgroundProvider(env: Env, accountId: string, chosen: ApiProviderId | null | undefined): Promise<ApiProviderId | null> {
  if (chosen) return chosen;
  for (const p of ["openrouter", "anthropic", "openai", "xai", "litellm"] as const) if (await providerCredentials(env, accountId, p)) return p;
  return null;
}

// ---------------------------------------------------------------- pricing

// OpenRouter publishes every model's per-token rates; direct providers don't report a call's cost,
// so their calls are priced from those rates. Cached per isolate for an hour.
let rates: { at: number; byId: Map<string, Price> } | null = null;

async function priceFor(env: Env, id: string): Promise<Price | null> {
  if (!rates || Date.now() - rates.at > 3_600_000) {
    try {
      const res = await fetch(`${env.OPENROUTER_BASE_URL.replace(/\/$/, "")}/models`, { signal: AbortSignal.timeout(10_000) });
      const json = (await res.json()) as { data?: { id: string; pricing?: { prompt?: string; completion?: string; input_cache_read?: string } }[] };
      const byId = new Map<string, Price>();
      for (const m of json.data ?? []) {
        const prompt = Number(m.pricing?.prompt);
        const completion = Number(m.pricing?.completion);
        if (Number.isFinite(prompt) && Number.isFinite(completion)) byId.set(m.id, { prompt, completion, ...(m.pricing?.input_cache_read ? { cacheRead: Number(m.pricing.input_cache_read) } : {}) });
      }
      rates = { at: Date.now(), byId };
    } catch {
      rates = { at: Date.now() - 3_000_000, byId: rates?.byId ?? new Map() }; // retry in ten minutes
    }
  }
  return rates.byId.get(id) ?? null;
}

/** A client whose calls carry a cost, priced from OpenRouter's rates when the provider doesn't report one. */
function priced(env: Env, provider: ApiProviderId, llm: LLM): LLM {
  if (provider === "openrouter") return llm;
  return {
    async chat(req: ChatRequest) {
      const res = await llm.chat(req);
      const id = catalogueId(provider, req.model);
      const price = id ? await priceFor(env, id).catch(() => null) : null;
      return price ? { ...res, usage: { ...res.usage, cost: priceUsage(res.usage, price) } } : res;
    },
  };
}

/** The models a bot on `provider` uses: its own for the conversation, the provider's fast one for the cheap calls. */
export function providerModels(env: Env, provider: ApiProviderId, botModel?: string | null): { main: string; fast: string; review: string } {
  const defaults = PROVIDERS[provider].models;
  if (provider === "openrouter" || !defaults) {
    if (provider === "openrouter") return { main: env.DEFAULT_MODEL, fast: env.FAST_MODEL, review: env.REVIEW_MODEL };
    // LiteLLM: the proxy's model names are the account's own, so every call uses the bot's model.
    const m = botModel || "";
    return { main: m, fast: m, review: m };
  }
  return { main: defaults.main, fast: defaults.fast, review: defaults.fast };
}

/** A ready client for a bot's provider, or null when the account has no key for it. */
export async function resolveLLM(env: Env, accountId: string, provider: ApiProviderId): Promise<LLM | null> {
  const creds = await providerCredentials(env, accountId, provider);
  return creds ? priced(env, provider, createLLM(provider, creds, { appUrl: env.PUBLIC_URL })) : null;
}

export { createLLM };
