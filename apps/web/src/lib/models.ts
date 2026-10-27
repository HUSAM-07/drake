// Models for the composer's model menu, per provider: a short recommended list for each (OpenRouter's
// checked against its catalogue, October 2026) plus the live list for search. OpenRouter's catalogue
// is public; a direct provider's comes from the server, which asks with the account's key.
import { modelLabel, modelVendor, type ModelVendor, type ProviderId } from "@shipwith/core";
import { api } from "./api";

export interface ModelChoice {
  id: string;
  label: string;
  /** One-word hint shown on the right. */
  tier?: string;
}

export const RECOMMENDED: ModelChoice[] = [
  { id: "anthropic/claude-fable-5.1", label: "Fable 5.1", tier: "Most capable" },
  { id: "anthropic/claude-opus-5.5", label: "Opus 5.5", tier: "Deep work" },
  { id: "anthropic/claude-sonnet-5.5", label: "Sonnet 5.5", tier: "Balanced" },
  { id: "anthropic/claude-haiku-5.5", label: "Haiku 5.5", tier: "Fast" },
  { id: "anthropic/claude-sonnet-4.5", label: "Sonnet 4.5" },
  { id: "openai/gpt-5.6-sol", label: "GPT-5.6 Sol", tier: "Deep work" },
  { id: "openai/gpt-5.6-terra", label: "GPT-5.6 Terra", tier: "Balanced" },
  { id: "openai/gpt-5.6-luna", label: "GPT-5.6 Luna", tier: "Fast" },
  { id: "google/gemini-4-argon", label: "Gemini 4 Argon", tier: "Deep work" },
  { id: "google/gemini-3.8-flash", label: "Gemini 3.8 Flash", tier: "Fast" },
  { id: "x-ai/grok-4.7", label: "Grok 4.7" },
  { id: "deepseek/deepseek-v4-pro", label: "DeepSeek V4 Pro" },
  { id: "moonshotai/kimi-k3", label: "Kimi K3" },
  { id: "qwen/qwen3.8-max-prime", label: "Qwen3.8 Max Prime" },
];

/** Each direct provider's own model ids (OpenRouter's are RECOMMENDED above). */
const DIRECT: Partial<Record<ProviderId, ModelChoice[]>> = {
  anthropic: [
    { id: "claude-fable-5-1", label: "Fable 5.1", tier: "Most capable" },
    { id: "claude-opus-5-5", label: "Opus 5.5", tier: "Deep work" },
    { id: "claude-sonnet-5-5", label: "Sonnet 5.5", tier: "Balanced" },
    { id: "claude-haiku-5-5", label: "Haiku 5.5", tier: "Fast" },
  ],
  openai: [
    { id: "gpt-5.6-sol", label: "GPT-5.6 Sol", tier: "Deep work" },
    { id: "gpt-5.6-terra", label: "GPT-5.6 Terra", tier: "Balanced" },
    { id: "gpt-5.6-luna", label: "GPT-5.6 Luna", tier: "Fast" },
  ],
  xai: [{ id: "grok-4.7", label: "Grok 4.7" }],
  // Claude Code's own aliases: whichever version the user's plan and Claude Code offer.
  "claude-code": [
    { id: "opus", label: "Opus", tier: "Deep work" },
    { id: "sonnet", label: "Sonnet", tier: "Balanced" },
    { id: "haiku", label: "Haiku", tier: "Fast" },
  ],
};

/** The recommended models for a provider (a LiteLLM proxy's names are its own: none). */
export const recommendedFor = (p: ProviderId): ModelChoice[] => (p === "openrouter" ? RECOMMENDED : (DIRECT[p] ?? []));

/** The providers in the model menu, in order. */
export const PROVIDER_MENU: { id: ProviderId; label: string; note: string }[] = [
  { id: "openrouter", label: "OpenRouter", note: "Any model, on one key" },
  { id: "anthropic", label: "Anthropic", note: "Claude, on your Anthropic key" },
  { id: "openai", label: "OpenAI", note: "GPT, on your OpenAI key" },
  { id: "xai", label: "xAI", note: "Grok, on your xAI key" },
  { id: "litellm", label: "LiteLLM", note: "Your own proxy's models" },
  { id: "claude-code", label: "Claude plan", note: "Chat runs in your own Claude Code" },
];
export const providerLabel = (p: ProviderId | null | undefined) => PROVIDER_MENU.find((x) => x.id === (p ?? "openrouter"))?.label ?? "OpenRouter";

export const VENDORS: { id: ModelVendor | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "anthropic", label: "Anthropic" },
  { id: "openai", label: "OpenAI" },
  { id: "google", label: "Google" },
  { id: "other", label: "Others" },
];

let catalogue: Promise<ModelChoice[]> | null = null;

/** OpenRouter's public model list (no key needed), cached for the session. */
export function liveModels(): Promise<ModelChoice[]> {
  catalogue ??= fetch("https://openrouter.ai/api/v1/models")
    .then((r) => r.json() as Promise<{ data: { id: string; name: string; supported_parameters?: string[] }[] }>)
    .then((j) =>
      j.data
        .filter((m) => !m.id.includes(":") && (m.supported_parameters ?? []).includes("tools"))
        .map((m) => ({ id: m.id, label: m.name.replace(/^[^:]+:\s*/, "") })),
    )
    .catch(() => {
      catalogue = null;
      return [];
    });
  return catalogue;
}

const direct = new Map<ProviderId, Promise<ModelChoice[]>>();

/** A direct provider's models for this account's key, cached for the session (cleared when keys change). */
export function providerModels(p: ProviderId): Promise<ModelChoice[]> {
  if (p === "openrouter") return liveModels();
  // The plan's models are Claude Code's aliases; there's no key to ask with.
  if (p === "claude-code") return Promise.resolve([]);
  let list = direct.get(p);
  if (!list) {
    list = api
      .providerModels(p)
      .then((r) => r.models.map((id) => ({ id, label: recommendedFor(p).find((m) => m.id === id)?.label ?? (p === "litellm" ? id : modelLabel(id)) })))
      .catch(() => {
        direct.delete(p);
        return [];
      });
    direct.set(p, list);
  }
  return list;
}
export const forgetProviderModels = (p?: ProviderId) => (p ? direct.delete(p) : direct.clear());

export function choiceLabel(id: string | null | undefined, fallback: string, provider: ProviderId = "openrouter"): string {
  return recommendedFor(provider).find((m) => m.id === id)?.label ?? fallback;
}

export const vendorOf = (id: string): ModelVendor => modelVendor(id);
