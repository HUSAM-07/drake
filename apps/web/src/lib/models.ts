// Models for the composer's model menu: a short recommended list (checked against OpenRouter's
// catalogue, October 2026) plus OpenRouter's live catalogue for search, tool-capable models only.
import { modelVendor, type ModelVendor } from "@shipwith/core";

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

export function choiceLabel(id: string | null | undefined, fallback: string): string {
  return RECOMMENDED.find((m) => m.id === id)?.label ?? fallback;
}

export const vendorOf = (id: string): ModelVendor => modelVendor(id);
