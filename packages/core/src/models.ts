// Model presentation for the board: a short human label ("Sonnet 4.5"), the vendor (for the
// avatar mark), and a fallback $/min used until an agent has a measured average of its own.
import type { LLM } from "./llm/openrouter";
import { extractJson } from "./util";

export type ModelVendor = "anthropic" | "openai" | "google" | "other";

export function modelVendor(model: string | null | undefined): ModelVendor {
  const m = (model ?? "").toLowerCase();
  if (m.startsWith("anthropic/") || m.includes("claude")) return "anthropic";
  if (m.startsWith("openai/") || /\bgpt|\bo\d/.test(m)) return "openai";
  if (m.startsWith("google/") || m.includes("gemini")) return "google";
  return "other";
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "anthropic/claude-sonnet-4.5" → "Sonnet 4.5", "openai/gpt-5.1-mini" → "GPT-5.1 Mini", "google/gemini-2.5-flash" → "Gemini 2.5 Flash". */
export function modelLabel(model: string | null | undefined): string {
  const id = (model ?? "").split("/").pop() ?? "";
  if (!id) return "Default model";
  const claude = id.match(/^claude-(?:(\d[\d.]*)-)?([a-z]+)(?:-(\d[\d.-]*))?/);
  if (claude) {
    const version = (claude[3] ?? claude[1] ?? "").replace(/-/g, ".");
    return `${cap(claude[2])}${version ? ` ${version}` : ""}`;
  }
  const gpt = id.match(/^gpt-([\w.]+?)(?:-(mini|nano|pro|turbo))?$/);
  if (gpt) return `GPT-${gpt[1]}${gpt[2] ? ` ${cap(gpt[2])}` : ""}`;
  const gemini = id.match(/^gemini-([\d.]+)-?(.*)$/);
  if (gemini) return `Gemini ${gemini[1]}${gemini[2] ? ` ${gemini[2].split("-").map(cap).join(" ")}` : ""}`;
  return id.split("-").map(cap).join(" ");
}

/** A model's context window in tokens (the Context Map's "/ 200k"); conservative where unsure. */
export function contextWindow(model: string | null | undefined): number {
  const m = (model ?? "").toLowerCase();
  if (m.includes("claude")) return 200_000;
  if (m.includes("gemini") || m.includes("gpt-4.1")) return 1_000_000;
  if (m.includes("gpt-5")) return 400_000;
  if (/(^|[/-])o\d/.test(m)) return 200_000;
  return 128_000;
}

/** Rough $/min of agent run time by model tier, before an agent has history of its own. */
export function fallbackCostPerMin(model: string | null | undefined): number {
  const m = (model ?? "").toLowerCase();
  if (m.includes("opus")) return 0.08;
  // "mini" must be its own word: "gemini" contains it.
  if (m.includes("haiku") || m.includes("flash") || /(^|[-/])(mini|nano)\b/.test(m)) return 0.01;
  if (m.includes("sonnet")) return 0.03;
  if (m.includes("gpt") || /\bo\d/.test(m)) return 0.06;
  if (m.includes("gemini")) return 0.03;
  return 0.03;
}

/** Services a task card can show an icon for. */
export const TASK_SERVICES = ["github", "slack", "notion", "figma", "hubspot", "stripe", "linear", "jira", "gmail", "google-drive", "google-docs", "supabase", "vercel", "sentry"] as const;

const ESTIMATE_PROMPT = `You estimate tasks for an AI agent team. Given a task, reply with JSON only:
{"minutes": <integer, how long a capable AI agent with a computer and tools needs, 2-240>,
 "services": [<zero or more of: ${TASK_SERVICES.join(", ")} — only services the task clearly involves>]}`;

/** Cheap-model estimate of a task's duration and the services it touches. */
export async function estimateTask(llm: LLM, model: string, title: string, body: string): Promise<{ minutes: number; services: string[] }> {
  const res = await llm.chat({
    model,
    messages: [
      { role: "system", content: ESTIMATE_PROMPT },
      { role: "user", content: `Task: ${title}${body ? `\n\n${body}` : ""}` },
    ],
    responseFormat: "json",
    maxTokens: 120,
    temperature: 0,
  });
  const parsed = extractJson<{ minutes?: number; services?: string[] }>(res.content) ?? {};
  const minutes = Math.round(Math.min(240, Math.max(2, Number(parsed.minutes) || 15)));
  const services = (Array.isArray(parsed.services) ? parsed.services : []).filter((s): s is string => (TASK_SERVICES as readonly string[]).includes(s)).slice(0, 4);
  return { minutes, services };
}
