import { describe, expect, it } from "vitest";
import { transcriptToMessages } from "../src/context";
import { contextMap } from "../src/contextmap";
import { Harness } from "../src/harness/harness";
import { runInline } from "../src/harness/inline";
import { executeTool } from "../src/harness/execute";
import { TOOL_MAP } from "../src/harness/tools";
import type { TranscriptEntry } from "../src/types";
import { isWidgetData, validateWidget, widgetCatalogPrompt, type WidgetData } from "../src/widgets";
import { bot, MemoryStore, runtime, ScriptedLLM } from "./fixtures";

const models = { main: "main", fast: "fast", review: "review" };
const snapshot = { model: "m", modelLabel: "M", vendor: "anthropic", window: 200_000, used: 3000, compactAt: 60_000, items: [] };

describe("widget catalog", () => {
  it("drives the tool description and validates calls with diagnostics", () => {
    expect(TOOL_MAP.get("show_widget")?.description).toBe(widgetCatalogPrompt());
    expect(widgetCatalogPrompt()).toMatch(/- trace: .*\n- context: /s);
    expect(validateWidget("trace", { runId: "run_1" })).toEqual({ ok: true, widget: "trace", props: { runId: "run_1" } });
    expect(validateWidget("chart", {})).toEqual({ ok: false, error: 'Unknown widget "chart". Valid widgets: trace, context.' });
    expect(validateWidget("context", { runId: "x" })).toEqual({ ok: false, error: 'context has no prop "runId". Its props: none.' });
    expect(validateWidget("trace", { runId: 5 })).toMatchObject({ ok: false });
  });

  it("show_widget asks the host to resolve it and returns the widget as the result's data", async () => {
    const rt = runtime(new MemoryStore());
    rt.showWidget = async (widget, props) => ({ output: "Showed the trace.", data: { kind: "widget", widget, props: { runId: props.runId ?? "run_latest" } } });
    const ok = await executeTool("show_widget", { widget: "trace" }, rt, []);
    expect(ok).toEqual({ ok: true, output: "Showed the trace.", data: { kind: "widget", widget: "trace", props: { runId: "run_latest" } } });
    const bad = await executeTool("show_widget", { widget: "pie" }, rt, []);
    expect(bad.ok).toBe(false);
    expect(bad.output).toMatch(/Valid widgets: trace, context/);
    const noHost = await executeTool("show_widget", { widget: "context" }, runtime(new MemoryStore()), []);
    expect(noHost).toEqual({ ok: false, output: "Widgets can't be shown here." });
  });

  it("keeps widget notes out of the model's context and the context map", () => {
    const at = Date.now();
    const base = { botId: bot.id, runId: null, thread: "dm", visible: true, createdAt: at } as const;
    const entries: TranscriptEntry[] = [
      { ...base, id: "e1", kind: "user", role: "user", text: "hi" },
      { ...base, id: "e2", kind: "system_note", role: "user", text: "What's in context right now", data: { kind: "widget", widget: "context", props: {}, snapshot } satisfies WidgetData },
      { ...base, id: "e3", kind: "system_note", role: "user", text: "Routine paused" },
    ];
    const msgs = transcriptToMessages(entries, "UTC");
    expect(msgs.map((m) => m.content)).toEqual([expect.anything(), "<note>Routine paused</note>"]);
    expect(isWidgetData(entries[1].data)).toBe(true);
    const prompt = { bot, coreMemory: [], skills: [], team: [], connections: [], project: null };
    const withNote = contextMap({ prompt, model: "anthropic/claude-sonnet-4.5", tools: [], summary: null, history: entries, compactAt: 60_000, tz: "UTC" });
    const without = contextMap({ prompt, model: "anthropic/claude-sonnet-4.5", tools: [], summary: null, history: entries.filter((e) => e.id !== "e2"), compactAt: 60_000, tz: "UTC" });
    expect(withNote.used).toBe(without.used);
  });

  it("compaction posts a UI-only context widget with the tokens before and after", async () => {
    const store = new MemoryStore();
    const long = "lorem ipsum ".repeat(400);
    for (let i = 0; i < 8; i++) {
      store.append({ runId: null, thread: "dm", kind: "user", role: "user", text: `${i} ${long}`, visible: true });
      store.append({ runId: null, thread: "dm", kind: "assistant", role: "assistant", text: `ok ${long}`, visible: true });
    }
    const llm = new ScriptedLLM((req) => ({ content: req.model === "fast" ? "Summary of earlier talk." : "Done." }));
    const rt = runtime(store);
    rt.showWidget = async (widget) => ({ output: "", data: { kind: "widget", widget, props: {}, snapshot } });
    const h = new Harness({ llm, models, store, runtime: rt, limits: { compactAtTokens: 4000, keepRecentTokens: 1500 } });
    const run = store.startRun({ text: "next" });
    const res = await runInline({ maxIterations: 4, execute: (_n, i) => h.step(run.id, i) });
    expect(res.status).toBe("completed");
    const note = store.entries.find((e) => e.kind === "system_note" && isWidgetData(e.data));
    expect(note?.text).toMatch(/^Earlier messages were summarised to keep the conversation within the context window \(\d+ messages, ~\d+k → ~\d+k tokens\)\.$/);
    const data = note!.data as WidgetData;
    expect(data).toMatchObject({ kind: "widget", widget: "context", reason: "compaction", snapshot });
    expect(data.tokens!.before).toBeGreaterThan(data.tokens!.after);
    // The model's call after compaction never sees the note.
    const main = llm.calls.filter((c) => c.model === "main").at(-1)!;
    expect(JSON.stringify(main.messages)).not.toContain("Earlier messages were summarised");
  });
});
