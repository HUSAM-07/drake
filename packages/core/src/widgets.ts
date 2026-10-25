// Widgets: small live views (the Trace Waterfall, the Context Map) shown inside a conversation.
// One catalog drives all three uses, so they can't drift apart: the show_widget tool's description
// (what the model may ask for, and when), the validator (bad calls come back as a diagnostic that
// lists the valid choices) and the web app's renderer (which looks components up by name).
//
// The model only names a widget and an id; the server resolves the data. A widget that needs a
// moment in time (the context at compaction) stores a snapshot; one that has a stable id (a run's
// trace) is fetched live when it renders, so it's never stale.
import type { ContextMapData } from "./contextmap";

export type WidgetName = "trace" | "context";

export interface WidgetSpec {
  label: string;
  /** For the tool description: what it shows and when it's the right answer. */
  usage: string;
  /** Allowed props and their types. */
  props: Record<string, "string">;
}

export const WIDGETS: Record<WidgetName, WidgetSpec> = {
  trace: {
    label: "Trace",
    usage: "trace: a waterfall of one run's model calls and tool calls, with time, tokens and cost. Use when asked where time or money went, why something was slow or expensive, or what you did step by step. Props: runId (optional; default: your latest finished run here).",
    props: { runId: "string" },
  },
  context: {
    label: "Context",
    usage: "context: a map of what fills your context window right now (system prompt, tools, memory, files, tool results, chat) and how much is free. Use when asked what you remember, what's in your memory or context, or how full it is. No props.",
    props: {},
  },
};

/** What a widget entry carries (a tool result's `data`, or a UI-only note's `data`). */
export interface WidgetData {
  kind: "widget";
  widget: WidgetName;
  props: Record<string, string>;
  /** Resolved by the server at that moment (context), when the widget isn't fetched live. */
  snapshot?: ContextMapData;
  /** Why it was shown, when the app showed it itself ("compaction"). */
  reason?: "asked" | "command" | "compaction";
  /** Compaction: context tokens before and after. */
  tokens?: { before: number; after: number };
}

export const isWidgetData = (d: unknown): d is WidgetData => !!d && typeof d === "object" && (d as { kind?: unknown }).kind === "widget" && typeof (d as { widget?: unknown }).widget === "string";

export const widgetNames = () => Object.keys(WIDGETS) as WidgetName[];

/** The show_widget tool's description, written from the catalog. */
export function widgetCatalogPrompt(): string {
  return `Show a live widget in the chat, under your reply. Use one only when it answers what the person asked better than words would; never more than one per reply, and not for small talk. After showing it, add a sentence or two of your own on what it shows. Widgets:\n${widgetNames()
    .map((n) => `- ${WIDGETS[n].usage}`)
    .join("\n")}`;
}

/** Checks a call against the catalog. Errors say what's allowed, so the next call can correct itself. */
export function validateWidget(name: unknown, props: unknown): { ok: true; widget: WidgetName; props: Record<string, string> } | { ok: false; error: string } {
  const valid = widgetNames();
  if (typeof name !== "string" || !(name in WIDGETS)) return { ok: false, error: `Unknown widget ${JSON.stringify(name)}. Valid widgets: ${valid.join(", ")}.` };
  const spec = WIDGETS[name as WidgetName];
  const out: Record<string, string> = {};
  const given = props && typeof props === "object" ? (props as Record<string, unknown>) : {};
  for (const [k, v] of Object.entries(given)) {
    if (v === undefined || v === null || v === "") continue;
    if (!(k in spec.props)) return { ok: false, error: `${name} has no prop ${JSON.stringify(k)}. Its props: ${Object.keys(spec.props).join(", ") || "none"}.` };
    if (typeof v !== "string") return { ok: false, error: `${name}.${k} must be a string.` };
    out[k] = v.slice(0, 120);
  }
  return { ok: true, widget: name as WidgetName, props: out };
}
