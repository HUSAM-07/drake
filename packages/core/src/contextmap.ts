// Context Map: what fills a bot's next model call, item by item (system prompt sections, tool
// definitions, files it read, tool results, the chat), sized in tokens with the same estimate the
// harness budgets compaction with. Pure: the host gathers the inputs, the web app draws the map.
import { buildSystemPrompt, IMAGE_TOKENS, wakeEnvelope, type PromptInputs } from "./context";
import { toolService } from "./harness/spans";
import { toSchemas } from "./harness/tools";
import { contextWindow, modelLabel, modelVendor } from "./models";
import type { ToolCall, TranscriptEntry } from "./types";
import { estimateTokens, safeJsonParse } from "./util";
import { isWidgetData } from "./widgets";

export type ContextKind = "system" | "tools" | "memory" | "file" | "chat" | "result" | "web" | "image";

export interface ContextItem {
  /** Stable across refreshes, so the map can animate an item growing. */
  id: string;
  kind: ContextKind;
  name: string;
  tokens: number;
  /** What it is, for the tile and its card ("File", "Tool result", "Memory"…). */
  label: string;
  /** One line of context for the card ("Read at 14:02", "41 turns with you and the agent"). */
  detail?: string;
  /** Icon hint (a tool service: "github", "docs", "terminal"…). */
  service?: string;
  /** Tool definitions only: the tools it describes. */
  tools?: { name: string; service: string }[];
}

export interface ContextMapData {
  model: string;
  modelLabel: string;
  vendor: string;
  window: number;
  used: number;
  /** History tokens at which the harness compacts the conversation. */
  compactAt: number;
  items: ContextItem[];
}

export interface ContextMapInputs {
  prompt: PromptInputs;
  model: string;
  /** Tool names whose schemas go out with the call (core + loaded). */
  tools: string[];
  /** The compaction summary of older messages, if any. */
  summary: string | null;
  /** Entries after the compaction cutoff, chronological. */
  history: TranscriptEntry[];
  compactAt: number;
  tz: string;
}

const tok = (s: unknown) => estimateTokens(typeof s === "string" ? s : JSON.stringify(s ?? ""));
const base = (p: string) => p.replace(/\/+$/, "").split("/").pop() || p;
const clock = (at: number, tz: string) => {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(at);
  } catch {
    return new Date(at).toISOString().slice(11, 16);
  }
};

/** Which tile a tool call belongs to: one per file, per command, per web host, per tool otherwise. */
function groupOf(name: string, args: Record<string, unknown> | null): { key: string; kind: ContextKind; name: string; label: string; service: string } {
  const a = args ?? {};
  const s = (k: string) => (typeof a[k] === "string" ? (a[k] as string) : "");
  const service = toolService(name);
  if ((name === "read_file" || name === "write_file") && s("path")) return { key: `file:${s("path")}`, kind: "file", name: base(s("path")), label: "File", service };
  if (name === "list_files") return { key: `dir:${s("path") || "/"}`, kind: "file", name: `${base(s("path") || "/workspace")}/`, label: "Folder", service };
  if (name.startsWith("docs_") && s("document")) return { key: `doc:${s("document")}`, kind: "file", name: s("title") || base(s("document")), label: "Doc", service };
  if (name === "shell") {
    const cmd = s("command").trim().split(/\s+/).slice(0, 2).join(" ") || "shell";
    return { key: `shell:${cmd}`, kind: "result", name: cmd, label: "Tool result", service };
  }
  if (name === "web_fetch" || name === "http_request" || name === "browser") {
    let host = "the web";
    try {
      host = new URL(s("url")).host || host;
    } catch {
      // not a URL
    }
    return { key: `web:${host}`, kind: "web", name: host, label: "Web page", service };
  }
  if (name.startsWith("memory_")) return { key: "memory", kind: "memory", name: "Memory lookups", label: "Memory", service };
  if (name.startsWith("supabase_")) return { key: "database", kind: "result", name: "Database", label: "Tool result", service };
  if (name === "tool_search") return { key: "tool_search", kind: "result", name: "Tool search", label: "Tool result", service };
  if (name === "spawn_subagent") return { key: "subagent", kind: "result", name: "Sub-agent reports", label: "Tool result", service };
  return { key: `tool:${name}`, kind: "result", name, label: "Tool result", service };
}

export function contextMap(p: ContextMapInputs): ContextMapData {
  const items: ContextItem[] = [];
  const push = (it: ContextItem) => it.tokens > 0 && items.push(it);

  // System prompt, section by section: build it with and without each one and measure the difference.
  const pr = p.prompt;
  const bare: PromptInputs = { ...pr, team: [], project: null, connections: [], setup: [], coreMemory: [], skills: [] };
  const sections: [string, string, Partial<PromptInputs>, string][] = [
    ["team", "Teammates", { team: pr.team }, `${pr.team.length} other bots it can message`],
    ["project", pr.project ? `Project: ${pr.project.name}` : "Project", { project: pr.project ?? null }, "The project it works in"],
    ["connections", "Connected accounts", { connections: pr.connections ?? [] }, `${pr.connections?.length ?? 0} connected services`],
    ["setup", "Your setup", { setup: pr.setup ?? [] }, "Its model, connections and machines"],
    ["core", "Core memory", { coreMemory: pr.coreMemory }, `${pr.coreMemory.length} things it always remembers`],
    ["skills", "Skills", { skills: pr.skills }, `${pr.skills.length} skills it can load`],
  ];
  const full = tok(buildSystemPrompt(pr));
  const bareTokens = tok(buildSystemPrompt(bare));
  const measured = sections.map(([id, name, extra, detail]) => ({ id, name, detail, tokens: Math.max(0, tok(buildSystemPrompt({ ...bare, ...extra })) - bareTokens) }));
  push({ id: "system", kind: "system", name: "System prompt", label: "System prompt", tokens: full - measured.reduce((n, m) => n + m.tokens, 0), detail: "Who it is, its role and how it operates" });

  const schemas = toSchemas(p.tools);
  push({ id: "tools", kind: "tools", name: "Tool definitions", label: "Tools", tokens: tok(schemas), detail: `${schemas.length} tools`, tools: schemas.map((t) => ({ name: t.function.name, service: toolService(t.function.name) })) });

  for (const m of measured) push({ id: m.id, kind: "memory", name: m.name, label: "Memory", tokens: m.tokens, detail: m.detail });
  if (p.summary) push({ id: "summary", kind: "memory", name: "Earlier conversation", label: "Summary", tokens: tok(p.summary) + 8, detail: "Older messages, compacted into a summary" });

  // The transcript: chat, and each tool call with its result, grouped into tiles.
  const results = new Map<string, TranscriptEntry>();
  for (const e of p.history) if (e.kind === "tool_result" && e.toolCallId) results.set(e.toolCallId, e);
  let chat = 0;
  let turns = 0;
  let images = 0;
  const groups = new Map<string, ContextItem & { calls: number; last: number }>();
  for (const e of p.history) {
    if (e.kind === "system_note" && isWidgetData(e.data)) continue; // UI only, never sent to the model
    if (e.kind === "user" || e.kind === "system_note") {
      chat += tok(e.kind === "user" ? wakeEnvelope(e, p.tz) : e.text) + 4;
      images += (e.attachments ?? []).filter((x) => x.kind === "image").length;
      if (e.kind === "user") turns++;
    } else if (e.kind === "assistant" || e.kind === "tool_call") {
      if (e.text.trim()) {
        chat += tok(e.text) + 4;
        turns++;
      }
      for (const c of (e.toolCalls ?? []) as ToolCall[]) {
        const args = safeJsonParse<Record<string, unknown> | null>(c.function.arguments, null);
        const g = groupOf(c.function.name, args);
        const size = tok(c.function.arguments) + tok(results.get(c.id)?.text ?? "") + 8;
        const cur = groups.get(g.key);
        if (cur) {
          cur.tokens += size;
          cur.calls++;
          cur.last = e.createdAt;
        } else groups.set(g.key, { id: g.key, kind: g.kind, name: g.name, label: g.label, service: g.service, tokens: size, calls: 1, last: e.createdAt });
      }
    }
  }
  const grouped = [...groups.values()];
  const order: ContextKind[] = ["file", "chat", "result", "web", "memory"];
  const finish = (g: (typeof grouped)[number]): ContextItem => ({
    id: g.id,
    kind: g.kind,
    label: g.label,
    service: g.service,
    tokens: g.tokens,
    name: g.kind === "file" || g.calls === 1 ? g.name : `${g.name} · ${g.calls}×`,
    detail: g.kind === "file" ? `${g.calls > 1 ? `Used ${g.calls}× · last ` : ""}${g.label === "Doc" ? "opened" : "read"} at ${clock(g.last, p.tz)}` : `${g.calls} call${g.calls > 1 ? "s" : ""}, last at ${clock(g.last, p.tz)}`,
  });
  for (const kind of order) {
    if (kind === "chat") push({ id: "chat", kind: "chat", name: "Chat", label: "Chat", tokens: chat, detail: `${turns} turn${turns === 1 ? "" : "s"} with you and the agent` });
    else for (const g of grouped.filter((x) => x.kind === kind)) push(finish(g));
  }
  if (images) push({ id: "images", kind: "image", name: images === 1 ? "Image" : `Images · ${images}`, label: "Image", tokens: images * IMAGE_TOKENS, detail: "Attached to your messages" });

  const window = contextWindow(p.model);
  return { model: p.model, modelLabel: modelLabel(p.model), vendor: modelVendor(p.model), window, used: items.reduce((n, i) => n + i.tokens, 0), compactAt: p.compactAt, items };
}
