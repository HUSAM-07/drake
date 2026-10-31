// The add-connection wizard (03-connect-ux.md §4): what can be connected, how a search narrows it,
// the prefilled label, and which of the three steps (Source → Account → Check) can be opened.
// Whether this server build supports a driver is the server's answer to the create call, never a
// list kept here: a driver that ships later starts working without a web change.
import { FLAVORS, isFlavor, joinDriverId } from "@shipwith/core";

export type SourceGroup = "subscription" | "key" | "local";

export interface Source {
  /** `driver` or `driver:flavor`, as connections carry it. */
  driverId: string;
  driver: string;
  flavor: string | null;
  group: SourceGroup;
  label: string;
  /** What it needs, on the card ("Claude Code on your Mac"). */
  needs: string;
  /** The default connection label's first part ("Claude" → "Claude · personal"). */
  short: string;
  /** Words a search should also match. */
  keywords?: string;
  /** OpenRouter: sign in on its page instead of pasting a key. */
  oneClick?: boolean;
}

const sub = (driverId: string, label: string, short: string, needs: string, keywords = ""): Source => {
  const [driver, flavor = null] = driverId.split(":");
  return { driverId, driver, flavor, group: "subscription", label, short, needs, keywords };
};
const key = (flavor: string, keywords = ""): Source => {
  const f = FLAVORS[flavor as keyof typeof FLAVORS];
  return { driverId: joinDriverId("openai-compatible", flavor), driver: "openai-compatible", flavor, group: "key", label: f.label, short: f.label, needs: f.baseUrl === null ? "Your server's URL and key" : `An API key from ${new URL(f.keyUrl || "https://example.com").host}`, keywords };
};

export const SOURCES: Source[] = [
  sub("claude-code", "Claude", "Claude", "Claude Code on your Mac", "anthropic pro max subscription plan"),
  sub("codex", "ChatGPT", "ChatGPT", "Codex on your Mac", "openai plus pro gpt subscription plan"),
  sub("cursor", "Cursor", "Cursor", "Cursor's CLI on your Mac", "cursor-agent"),
  sub("acp:gemini", "Gemini", "Gemini", "Gemini CLI on your Mac", "google"),
  sub("acp:grok", "Grok", "Grok", "Grok CLI on your Mac", "xai"),
  sub("opencode", "OpenCode", "OpenCode", "OpenCode on your Mac", "sst"),
  { driverId: "openrouter", driver: "openrouter", flavor: null, group: "key", label: "OpenRouter", short: "OpenRouter", needs: "One click, or a key", keywords: "any model credits", oneClick: true },
  { driverId: "anthropic", driver: "anthropic", flavor: null, group: "key", label: "Anthropic", short: "Anthropic", needs: "An API key from console.anthropic.com", keywords: "claude" },
  key("openai", "gpt chatgpt"),
  key("google", "gemini ai studio"),
  key("xai", "grok"),
  key("groq"),
  key("deepseek"),
  key("mistral"),
  key("together"),
  key("fireworks"),
  key("cerebras"),
  { ...key("litellm", "proxy gateway"), label: "LiteLLM proxy" },
  { ...key("custom", "openai-compatible vllm proxy self-hosted url"), label: "Any OpenAI-compatible URL", short: "Custom" },
  { ...key("ollama", "local llama"), group: "local", needs: "Ollama running on this Mac" },
  { ...key("lmstudio", "local"), group: "local", needs: "LM Studio's server on this Mac" },
];

export const GROUPS: { id: SourceGroup; title: string; note: string }[] = [
  { id: "subscription", title: "Use a subscription", note: "Runs on your machine." },
  { id: "key", title: "Use an API key", note: "Works everywhere, billed by the provider." },
  { id: "local", title: "Run locally", note: "Models on this Mac, nothing leaves it." },
];

export const TRADE_OFF = "Subscriptions cost nothing extra but run only on your machines. Keys work everywhere, billed by the provider.";

/** The sources to show: local models only in the Mac app; a search matches label, needs and keywords. */
export function filterSources(query: string, opts: { desktop: boolean }): { group: (typeof GROUPS)[number]; sources: Source[] }[] {
  const q = query.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  return GROUPS.filter((g) => g.id !== "local" || opts.desktop)
    .map((group) => ({
      group,
      sources: SOURCES.filter((s) => s.group === group.id && words.every((w) => `${s.label} ${s.needs} ${s.keywords ?? ""} ${s.driverId}`.toLowerCase().includes(w))),
    }))
    .filter((g) => g.sources.length > 0);
}

/** "Claude · personal", then "Claude · 2" for the next one, so two accounts never share a name. */
export function defaultLabel(source: Source, taken: string[]): string {
  const first = `${source.short} · personal`;
  if (!taken.includes(first)) return first;
  for (let n = 2; ; n++) if (!taken.includes(`${source.short} · ${n}`)) return `${source.short} · ${n}`;
}

export type Step = "source" | "account" | "check";
export const STEPS: { id: Step; label: string }[] = [
  { id: "source", label: "Source" },
  { id: "account", label: "Account" },
  { id: "check", label: "Check" },
];

/** A step opens once the ones before it are done: Account needs a source, Check needs the connection made. */
export function canOpen(step: Step, state: { source: Source | null; connectionId: string | null }): boolean {
  if (step === "source") return !state.connectionId;
  if (step === "account") return !!state.source && !state.connectionId;
  return !!state.connectionId;
}

/** Subscriptions run on a runner (or the cloud computer); local servers on this Mac's runner; keys anywhere. */
export const needsRunner = (s: Source) => s.group !== "key";

/** Whether a key source's form has a URL field (it has no fixed endpoint). */
export const needsUrl = (s: Source) => s.driver === "openai-compatible" && isFlavor(s.flavor) && FLAVORS[s.flavor].baseUrl === null;

/** The roles the Check step offers to fill with a new connection ("Use it for…"). */
export const QUICK_ROLES = [
  { role: "chat", label: "Chat", families: ["api"] },
  { role: "spec.writer", label: "Writing specs", families: ["agent", "api"] },
  { role: "code.builder", label: "Building", families: ["agent", "api"] },
  { role: "code.reviewers", label: "Code review", families: ["agent", "api"] },
] as const;
