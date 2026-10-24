// Naming for trace spans: what a model call, tool call or agent is called in the waterfall, and
// which icon it gets. Recording itself lives in harness.ts.
import { modelLabel, modelVendor } from "../models";
import type { Span, ToolCall, Usage } from "../types";

export { modelLabel };

/** Keeps span input / output short: the trace shows a glimpse, the transcript has the rest. */
export function clip(value: unknown, max = 600): string {
  const s = typeof value === "string" ? value : JSON.stringify(value ?? "");
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** The model's vendor ("anthropic", "openai", "google", "other"), for the span's icon. */
export const modelFamily = (model: string) => modelVendor(model);

const SERVICES: [RegExp, string][] = [
  [/^gmail_/, "gmail"],
  [/^docs_/, "docs"],
  [/^drive_/, "drive"],
  [/^supabase_/, "database"],
  [/^(shell)$/, "terminal"],
  [/^(read_file|write_file|list_files)$/, "files"],
  [/^(web_fetch|http_request|browser)$/, "globe"],
  [/^(memory_search|memory_write|save_skill|load_skill)$/, "memory"],
  [/^(tool_search)$/, "search"],
  [/^(send_to_user)$/, "message"],
  [/^(send_to_bot)$/, "bot"],
  [/^(create_routine|list_routines|delete_routine)$/, "clock"],
  [/^(create_task)$/, "board"],
];

export const toolService = (name: string) => SERVICES.find(([re]) => re.test(name))?.[1] ?? "tool";

/** The one argument that says what a call is about, for the muted detail next to its name. */
export function argSummary(args: Record<string, unknown> | null): string {
  if (!args) return "";
  for (const key of ["query", "command", "path", "url", "to", "title", "document", "handle", "name", "cron", "task", "text", "sql"]) {
    const v = args[key];
    if (typeof v === "string" && v.trim()) {
      const s = key === "url" ? v.replace(/^https?:\/\//, "") : v;
      return clip(s, 80);
    }
  }
  return "";
}

/** A model call is named by what it did: the start of its reply, or the tools it chose. */
export function llmName(content: string | null | undefined, calls: ToolCall[]): string {
  const text = (content ?? "").replace(/\s+/g, " ").trim();
  if (text) {
    const first = text.split(/(?<=[.!?:])\s/)[0];
    return first.length > 48 ? `${first.slice(0, 47).trimEnd()}…` : first;
  }
  if (calls.length) {
    const names = [...new Set(calls.map((c) => c.function.name))];
    return `Calls ${names.slice(0, 3).join(", ")}${names.length > 3 ? "…" : ""}`;
  }
  return "Reply";
}

export const usageFields = (u?: Partial<Usage>): Pick<Span, "tokensIn" | "tokensOut" | "cost"> => ({
  tokensIn: u?.promptTokens ?? 0,
  tokensOut: u?.completionTokens ?? 0,
  cost: u?.cost ?? 0,
});
