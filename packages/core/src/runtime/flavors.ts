// OpenAI-compatible flavors. Many vendors speak OpenAI's chat completions API with small
// differences; each one is a plain object of overrides, never a vendor check in the client
// (T3 Code's rule for ACP agents: "Never add agent-id checks to the generic adapter").

export type FlavorId =
  | "openai"
  | "xai"
  | "google"
  | "groq"
  | "deepseek"
  | "mistral"
  | "together"
  | "fireworks"
  | "cerebras"
  | "litellm"
  | "custom"
  | "ollama"
  | "lmstudio";

export interface FlavorQuirks {
  /** Models that accept only the default temperature (reasoning models). */
  dropsTemperatureFor?: RegExp;
  /** Newer OpenAI models want max_completion_tokens. */
  maxTokensField?: "max_tokens" | "max_completion_tokens";
  /** Where the request's `effort` goes, for the models matched by `reasoningFor`. */
  reasoningField?: "reasoning_effort";
  reasoningFor?: RegExp;
  /** Models that need explicit cache_control marks (a proxy in front of Claude or Gemini). */
  explicitCacheFor?: RegExp;
}

export interface OpenAIFlavor {
  id: FlavorId;
  label: string;
  vendor: string;
  /** Null: the user gives the URL (a LiteLLM proxy, any other compatible server). */
  baseUrl: string | null;
  keyUrl: string;
  keyHint: string;
  /** Local servers (Ollama, LM Studio) take no key. */
  needsKey: boolean;
  /** Only reachable from the user's own machine: runner (Mac app) only. */
  local?: boolean;
  /** Path of the model list under the base (default /models). */
  modelsPath?: string;
  /** The chat models among the listed ids (lists often include embeddings, audio, images). */
  filterModels?: (ids: string[]) => string[];
  quirks?: FlavorQuirks;
  /** Default models when a bot names none: `main` for the conversation, `fast` for the cheap calls. */
  models?: { main: string; fast: string } | null;
}

const OPENAI_REASONING = /^(o\d|gpt-5)/;

export const FLAVORS: Record<FlavorId, OpenAIFlavor> = {
  openai: {
    id: "openai",
    label: "OpenAI",
    vendor: "openai",
    baseUrl: "https://api.openai.com/v1",
    keyUrl: "https://platform.openai.com/api-keys",
    keyHint: "sk-…",
    needsKey: true,
    filterModels: (ids) => ids.filter((id) => /^(gpt|o\d|chatgpt)/.test(id) && !/(audio|realtime|transcribe|tts|image|search)/.test(id)),
    quirks: { dropsTemperatureFor: OPENAI_REASONING, maxTokensField: "max_completion_tokens", reasoningField: "reasoning_effort", reasoningFor: OPENAI_REASONING },
    models: { main: "gpt-5.6-terra", fast: "gpt-5.6-luna" },
  },
  xai: { id: "xai", label: "xAI", vendor: "xai", baseUrl: "https://api.x.ai/v1", keyUrl: "https://console.x.ai", keyHint: "xai-…", needsKey: true, models: { main: "grok-4.7", fast: "grok-4.7" } },
  google: {
    id: "google",
    label: "Google Gemini",
    vendor: "google",
    // Gemini's OpenAI-compatible endpoint.
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyUrl: "https://aistudio.google.com/apikey",
    keyHint: "AIza…",
    needsKey: true,
    // It lists "models/gemini-…"; requests take the bare id.
    filterModels: (ids) => ids.map((id) => id.replace(/^models\//, "")).filter((id) => /^gemini/.test(id) && !/(embedding|aqa|imagen|tts)/.test(id)),
  },
  groq: { id: "groq", label: "Groq", vendor: "groq", baseUrl: "https://api.groq.com/openai/v1", keyUrl: "https://console.groq.com/keys", keyHint: "gsk_…", needsKey: true, filterModels: (ids) => ids.filter((id) => !/(whisper|tts|guard)/.test(id)) },
  deepseek: { id: "deepseek", label: "DeepSeek", vendor: "deepseek", baseUrl: "https://api.deepseek.com/v1", keyUrl: "https://platform.deepseek.com/api_keys", keyHint: "sk-…", needsKey: true },
  mistral: { id: "mistral", label: "Mistral", vendor: "mistral", baseUrl: "https://api.mistral.ai/v1", keyUrl: "https://console.mistral.ai/api-keys", keyHint: "…", needsKey: true, filterModels: (ids) => ids.filter((id) => !/(embed|moderation|ocr)/.test(id)) },
  together: { id: "together", label: "Together AI", vendor: "together", baseUrl: "https://api.together.xyz/v1", keyUrl: "https://api.together.ai/settings/api-keys", keyHint: "…", needsKey: true },
  fireworks: { id: "fireworks", label: "Fireworks", vendor: "fireworks", baseUrl: "https://api.fireworks.ai/inference/v1", keyUrl: "https://fireworks.ai/account/api-keys", keyHint: "fw_…", needsKey: true },
  cerebras: { id: "cerebras", label: "Cerebras", vendor: "cerebras", baseUrl: "https://api.cerebras.ai/v1", keyUrl: "https://cloud.cerebras.ai", keyHint: "csk-…", needsKey: true },
  // The proxy forwards cache_control to Claude and Gemini models.
  litellm: { id: "litellm", label: "LiteLLM", vendor: "litellm", baseUrl: null, keyUrl: "https://docs.litellm.ai/docs/proxy/virtual_keys", keyHint: "sk-… (your proxy's key)", needsKey: true, quirks: { explicitCacheFor: /claude|gemini/i }, models: null },
  custom: { id: "custom", label: "OpenAI-compatible", vendor: "other", baseUrl: null, keyUrl: "", keyHint: "Your server's key", needsKey: true, models: null },
  ollama: { id: "ollama", label: "Ollama", vendor: "local", baseUrl: "http://127.0.0.1:11434/v1", keyUrl: "https://ollama.com/download", keyHint: "", needsKey: false, local: true, models: null },
  lmstudio: { id: "lmstudio", label: "LM Studio", vendor: "local", baseUrl: "http://127.0.0.1:1234/v1", keyUrl: "https://lmstudio.ai", keyHint: "", needsKey: false, local: true, models: null },
};

export const FLAVOR_IDS = Object.keys(FLAVORS) as FlavorId[];
export const isFlavor = (f: unknown): f is FlavorId => typeof f === "string" && f in FLAVORS;

/** OpenAI-compatible routes on a user's server live under /v1 (a LiteLLM proxy, a custom one). */
export const v1Base = (url: string) => {
  const u = url.replace(/\/+$/, "");
  return /\/v1$/.test(u) ? u : `${u}/v1`;
};

/** The base URL a flavor calls: the user's own (under /v1) for proxies, an override, or the flavor's. */
export function flavorBase(flavor: OpenAIFlavor, override?: string | null): string {
  if (flavor.baseUrl === null) return v1Base(override ?? "");
  return (override || flavor.baseUrl).replace(/\/+$/, "");
}
