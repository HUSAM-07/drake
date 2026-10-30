// The api driver family: a key and an HTTP API, behind the `LLM` interface. Three drivers cover
// every vendor: Anthropic's Messages API, OpenRouter, and `openai-compatible` with flavors. This is
// the one place a client is built from a connection's config, on the server, the runner and in the
// shipwith harness alike.
import type { ProviderId, SubscriptionProviderId } from "../types";
import { Anthropic } from "../llm/anthropic";
import { needsExplicitCacheControl, type LLM } from "../llm/base";
import { OpenAICompatible } from "../llm/openai-compatible";
import { OpenRouter } from "../llm/openrouter";
import { FLAVORS, flavorBase, isFlavor, type FlavorId } from "./flavors";

export type ApiDriverId = "anthropic" | "openrouter" | "openai-compatible";
export const API_DRIVER_IDS: ApiDriverId[] = ["anthropic", "openrouter", "openai-compatible"];
export const isApiDriver = (d: unknown): d is ApiDriverId => API_DRIVER_IDS.includes(d as ApiDriverId);

/** What it takes to build a client: the driver, its flavor, and the connection's secrets. */
export interface ApiLlmSpec {
  driver: ApiDriverId;
  flavor?: FlavorId | null;
  apiKey: string;
  /** Required for flavors without a fixed URL (litellm, custom); an override for the others (tests). */
  baseUrl?: string | null;
}

export interface ApiLlmOptions {
  fetch?: typeof fetch;
  /** OpenRouter's attribution header. */
  appUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
}

const ANTHROPIC_BASE = "https://api.anthropic.com";
const OPENROUTER_BASE = "https://openrouter.ai/api/v1";

/** A ready client for a connection. */
export function createApiLLM(spec: ApiLlmSpec, opts: ApiLlmOptions = {}): LLM {
  const common = { fetch: opts.fetch, timeoutMs: opts.timeoutMs, maxRetries: opts.maxRetries };
  switch (spec.driver) {
    case "anthropic":
      return new Anthropic({ apiKey: spec.apiKey, baseUrl: spec.baseUrl ?? ANTHROPIC_BASE, ...common });
    case "openrouter":
      return new OpenRouter({ apiKey: spec.apiKey, baseUrl: spec.baseUrl ?? OPENROUTER_BASE, appUrl: opts.appUrl, appName: "shipwith", ...common });
    case "openai-compatible": {
      if (!isFlavor(spec.flavor)) throw new Error(`Unknown OpenAI-compatible flavor "${spec.flavor}"`);
      const f = FLAVORS[spec.flavor];
      if (f.baseUrl === null && !spec.baseUrl) throw new Error(`${f.label} needs its server's URL`);
      return new OpenAICompatible({ apiKey: spec.apiKey, baseUrl: flavorBase(f, spec.baseUrl), name: f.label, quirks: f.quirks, ...common });
    }
  }
}

/** The request that lists a connection's models (it doubles as the key check: 401/403 means a bad key). */
export function modelsRequest(spec: Omit<ApiLlmSpec, "apiKey"> & { apiKey?: string }): { url: string; headers: Record<string, string> } {
  if (spec.driver === "anthropic") {
    return { url: `${(spec.baseUrl ?? ANTHROPIC_BASE).replace(/\/$/, "")}/v1/models?limit=100`, headers: { "x-api-key": spec.apiKey ?? "", "anthropic-version": "2023-06-01" } };
  }
  const auth: Record<string, string> = spec.apiKey ? { authorization: `Bearer ${spec.apiKey}` } : {};
  if (spec.driver === "openrouter") return { url: `${(spec.baseUrl ?? OPENROUTER_BASE).replace(/\/$/, "")}/models`, headers: auth };
  const f = FLAVORS[isFlavor(spec.flavor) ? spec.flavor : "custom"];
  return { url: `${flavorBase(f, spec.baseUrl)}${f.modelsPath ?? "/models"}`, headers: auth };
}

/** The chat model ids in a model list response, sorted. */
export function parseModelList(spec: Pick<ApiLlmSpec, "driver" | "flavor">, json: unknown): string[] {
  const data = (json as { data?: { id?: unknown }[]; models?: { id?: unknown; name?: unknown }[] }) ?? {};
  const rows = data.data ?? data.models ?? [];
  const ids = rows.map((m) => (typeof m.id === "string" ? m.id : typeof (m as { name?: unknown }).name === "string" ? ((m as { name: string }).name as string) : null)).filter((id): id is string => !!id);
  const flavor = spec.driver === "openai-compatible" && isFlavor(spec.flavor) ? FLAVORS[spec.flavor] : null;
  return [...new Set(flavor?.filterModels ? flavor.filterModels(ids) : ids)].sort();
}

/** Whether a model on this driver needs explicit cache_control marks (the harness's breakpoints). */
export const explicitCache = (spec: Pick<ApiLlmSpec, "driver" | "flavor">, model: string): boolean =>
  spec.driver === "anthropic" || (spec.driver === "openrouter" && needsExplicitCacheControl(model)) || (spec.driver === "openai-compatible" && !!(isFlavor(spec.flavor) && FLAVORS[spec.flavor].quirks?.explicitCacheFor?.test(model)));

// ---------------------------------------------------------------- the old ProviderId names

/** The driver and flavor each old `ProviderId` maps to (bots, /api/keys and /api/providers keep them for a release). */
export const LEGACY_PROVIDERS: Record<Exclude<ProviderId, SubscriptionProviderId>, { driver: ApiDriverId; flavor: FlavorId | null }> = {
  openrouter: { driver: "openrouter", flavor: null },
  anthropic: { driver: "anthropic", flavor: null },
  openai: { driver: "openai-compatible", flavor: "openai" },
  xai: { driver: "openai-compatible", flavor: "xai" },
  litellm: { driver: "openai-compatible", flavor: "litellm" },
};

/** The old ProviderId for a driver and flavor, when there is one. */
export function legacyProviderFor(driver: string, flavor: string | null | undefined): Exclude<ProviderId, SubscriptionProviderId> | null {
  for (const [p, d] of Object.entries(LEGACY_PROVIDERS)) if (d.driver === driver && (d.flavor ?? null) === (flavor ?? null)) return p as Exclude<ProviderId, SubscriptionProviderId>;
  return null;
}

/** A label for a driver and flavor ("Groq", "Anthropic", "OpenRouter"). */
export function apiDriverLabel(driver: ApiDriverId, flavor?: string | null): string {
  if (driver === "anthropic") return "Anthropic";
  if (driver === "openrouter") return "OpenRouter";
  return isFlavor(flavor) ? FLAVORS[flavor].label : "OpenAI-compatible";
}
