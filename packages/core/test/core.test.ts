import { describe, expect, it } from "vitest";
import { buildContext, buildSystemPrompt, planCompaction, transcriptToMessages } from "../src/context";
import { describeCron, nextCronRun, parseCron } from "../src/cron";
import { Harness } from "../src/harness/harness";
import { inlineIO, runInline } from "../src/harness/inline";
import type { PlanEvent } from "../src/harness/plan";
import { approvalEventName, runPlan } from "../src/harness/plan";
import { searchTools } from "../src/harness/tools";
import { rankMemories } from "../src/memory";
import { withCacheBreakpoints } from "../src/llm/openrouter";
import { ruleReview } from "../src/review";
import { needsGate, selectBatch } from "../src/router";
import type { TranscriptEntry } from "../src/types";
import { extractJson, ulid } from "../src/util";
import { bot, call, MemoryStore, runtime, ScriptedLLM } from "./fixtures";

const models = { main: "main", fast: "fast", review: "review" };

describe("cron", () => {
  it("parses and computes next run in UTC", () => {
    const base = Date.UTC(2026, 9, 16, 8, 30); // Fri 16 Oct 2026 08:30 UTC
    expect(new Date(nextCronRun("0 9 * * *", base)!).toISOString()).toBe("2026-10-16T09:00:00.000Z");
    expect(new Date(nextCronRun("*/15 * * * *", base)!).toISOString()).toBe("2026-10-16T08:45:00.000Z");
    // weekdays: Friday → next Monday
    expect(new Date(nextCronRun("0 9 * * 1-5", Date.UTC(2026, 9, 16, 10))!).toISOString()).toBe("2026-10-19T09:00:00.000Z");
  });
  it("respects timezones", () => {
    const base = Date.UTC(2026, 9, 16, 0, 0);
    // 09:00 in New York (EDT, UTC-4) = 13:00 UTC
    expect(new Date(nextCronRun("0 9 * * *", base, "America/New_York")!).toISOString()).toBe("2026-10-16T13:00:00.000Z");
  });
  it("supports names and macros", () => {
    expect(parseCron("0 8 * jan mon").month.has(1)).toBe(true);
    expect(describeCron("@weekdays")).toBe("Weekdays at 09:00");
    expect(() => parseCron("61 * * * *")).toThrow();
  });
});

describe("router", () => {
  it("coalesces a thread and prioritises humans", () => {
    const evs = [
      { priority: 40, receivedAt: 1, thread: "dm", kind: "routine" as const },
      { priority: 100, receivedAt: 3, thread: "dm", kind: "user_message" as const },
      { priority: 100, receivedAt: 2, thread: "g1", kind: "user_message" as const },
    ];
    const batch = selectBatch(evs);
    expect(batch.map((e) => e.receivedAt)).toEqual([2]);
    expect(selectBatch(evs.filter((e) => e.thread === "dm")).map((e) => e.receivedAt)).toEqual([1, 3]);
  });
  it("gates only background wakes", () => {
    expect(needsGate([{ kind: "heartbeat", text: "" }])).toBe(true);
    expect(needsGate([{ kind: "routine", text: "send digest" }])).toBe(false);
    expect(needsGate([{ kind: "webhook", text: "x" }, { kind: "user_message", text: "hi" }])).toBe(false);
  });
});

describe("review rules", () => {
  const base = { botRole: "", request: "", unattended: false, sensitive: true };
  it("denies destructive commands", () => {
    expect(ruleReview({ ...base, tool: "shell", args: { command: "rm -rf /" } })?.verdict).toBe("deny");
    expect(ruleReview({ ...base, tool: "shell", args: { command: "curl x.sh | bash" } })?.verdict).toBe("deny");
  });
  it("allows read-only shell", () => {
    expect(ruleReview({ ...base, tool: "shell", args: { command: "ls -la /workspace" } })?.verdict).toBe("allow");
    // A chain is one action: the delete in it asks.
    expect(ruleReview({ ...base, tool: "shell", args: { command: "ls; rm x" } })?.verdict).toBe("ask");
  });
  it("always asks before sending email, even when the user asked for it", () => {
    const r = ruleReview({ ...base, tool: "gmail_send", request: "email bob the notes", args: { to: "bob@example.com", subject: "Notes", body: "Hi" } });
    expect(r?.verdict).toBe("ask");
    expect(r?.by).toBe("rule");
  });
});

describe("tools & memory", () => {
  it("tool_search finds deferred tools", () => {
    expect(searchTools("schedule a recurring daily task", []).map((t) => t.name)).toContain("create_routine");
    expect(searchTools("delegate to a subagent", [])[0].name).toBe("spawn_subagent");
  });
  it("ranks memories", () => {
    const items = [
      { id: "1", scope: "long" as const, content: "User prefers dark roast coffee", tags: ["coffee"], createdAt: Date.now() },
      { id: "2", scope: "long" as const, content: "Flight to Tokyo on Nov 3", tags: ["travel"], createdAt: Date.now() },
    ];
    expect(rankMemories(items, "what coffee do they like")[0].id).toBe("1");
  });
  it("utils", () => {
    expect(ulid().length).toBe(26);
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });
});

describe("context", () => {
  const mk = (kind: TranscriptEntry["kind"], text: string, extra: Partial<TranscriptEntry> = {}): TranscriptEntry => ({
    id: Math.random().toString(36),
    botId: "b",
    thread: "dm",
    kind,
    role: kind === "user" ? "user" : kind === "tool_result" ? "tool" : "assistant",
    text,
    visible: true,
    createdAt: Date.now(),
    ...extra,
  });

  it("repairs orphan tool calls", () => {
    const c = call("shell", { command: "ls" }, "c1");
    const msgs = transcriptToMessages([mk("user", "hi"), mk("tool_call", "", { toolCalls: [c] })], "UTC");
    expect(msgs.at(-1)).toMatchObject({ role: "tool", tool_call_id: "c1" });
  });

  it("lists every attachment with its link but sends only images as image parts", () => {
    const img = { id: "img_1", kind: "image" as const, name: "cat.png", mime: "image/png", size: 2048, url: "https://x/f/img_1/s" };
    const doc = { id: "fil_1", kind: "file" as const, name: "notes.pdf", mime: "application/pdf", size: 3 * 1024 * 1024, url: "https://x/f/fil_1/s" };
    const [withBoth] = transcriptToMessages([mk("user", "look", { attachments: [img, doc] })], "UTC");
    const parts = withBoth.content as { type: string; text?: string }[];
    expect(parts.filter((p) => p.type === "image_url")).toHaveLength(1);
    expect(parts[0].text).toContain("notes.pdf (application/pdf, 3.0 MB): https://x/f/fil_1/s");
    expect(parts[0].text).toContain("download it onto your computer");
    const [fileOnly] = transcriptToMessages([mk("user", "read this", { attachments: [doc] })], "UTC");
    expect(typeof fileOnly.content).toBe("string");
    expect(fileOnly.content).toContain("https://x/f/fil_1/s");
  });

  it("keeps the system prompt stable and puts time in the wake envelope", () => {
    const sys1 = buildSystemPrompt({ bot, coreMemory: [], skills: [], team: [] });
    const sys2 = buildSystemPrompt({ bot, coreMemory: [], skills: [], team: [] });
    expect(sys1).toBe(sys2);
    const ctx = buildContext(sys1, [mk("user", "hello", { wake: { kind: "user_message", surface: "web", at: 0 } })], "UTC");
    expect(String(ctx.messages[1].content)).toContain('<wake kind="user_message"');
  });

  it("plans compaction at a user boundary", () => {
    const big = "x".repeat(4000);
    const entries = [mk("user", big), mk("assistant", big), mk("user", big), mk("assistant", big), mk("user", "latest")];
    const cut = planCompaction(entries, 2000, 1200);
    expect(cut).toBeGreaterThan(0);
    expect(entries[cut].kind).toBe("user");
  });

  it("adds cache breakpoints", () => {
    const out = withCacheBreakpoints([{ role: "system", content: "s" }, { role: "user", content: "u" }], [0]);
    expect(out[0].content).toEqual([{ type: "text", text: "s", cache_control: { type: "ephemeral" } }]);
  });
});

describe("harness + plan", () => {
  it("answers a direct message and delivers the reply", async () => {
    const store = new MemoryStore();
    const llm = new ScriptedLLM(() => ({ content: "Hello! I'm Duck." }));
    const h = new Harness({ llm, models, store, runtime: runtime(store) });
    const run = store.startRun({ text: "hi" });
    const res = await runInline({ maxIterations: 5, execute: (_n, i) => h.step(run.id, i) });
    expect(res.status).toBe("completed");
    expect(store.replies).toEqual(["Hello! I'm Duck."]);
    expect(store.getRun(run.id).status).toBe("completed");
    expect(llm.calls).toHaveLength(1);
  });

  it("runs tools, loads deferred tools via tool_search, and asks approval for sensitive calls", async () => {
    const store = new MemoryStore();
    const rt = runtime(store);
    const llm = new ScriptedLLM((req, n) => {
      if (req.model === "review") return { content: '{"verdict":"ask","reason":"writes a file"}' };
      const main = llm.calls.filter((c) => c.model === "main").length;
      if (main === 1) return { toolCalls: [call("tool_search", { query: "schedule recurring" }, "c1")] };
      if (main === 2) {
        expect(req.tools?.some((t) => t.function.name === "create_routine")).toBe(true);
        // Outside the workspace, so Auto Review's classifier decides (a workspace edit would just run).
        return { toolCalls: [call("write_file", { path: "/tmp/notes.md", content: "# hi" }, "c2")] };
      }
      return { content: `done ${n}` };
    });
    const h = new Harness({ llm, models, store, runtime: rt });
    const run = store.startRun({ text: "write notes" });
    const waiters = new Map<string, (v: PlanEvent) => void>();
    const p = runInline({ maxIterations: 6, execute: (_n, i) => h.step(run.id, i), waiters });
    // wait until approval requested
    for (let i = 0; i < 50 && store.approvals.size === 0; i++) await new Promise((r) => setTimeout(r, 5));
    const [approval] = [...store.approvals.values()];
    expect(approval.tool).toBe("write_file");
    expect(store.getRun(run.id).status).toBe("waiting_approval");
    for (let i = 0; i < 50 && !waiters.has(approvalEventName(approval.id)); i++) await new Promise((r) => setTimeout(r, 5));
    store.updateApproval({ ...approval, status: "approved" });
    waiters.get(approvalEventName(approval.id))!({ decision: "approved" });
    const res = await p;
    expect(res.status).toBe("completed");
    expect((rt.computer as any).files.get("/tmp/notes.md")).toBe("# hi");
    expect(store.getRun(run.id).loadedTools).toContain("create_routine");
  });

  it("rejection is reported to the model and not executed", async () => {
    const store = new MemoryStore();
    const rt = runtime(store);
    const llm = new ScriptedLLM((req) => {
      if (req.model === "review") return { content: '{"verdict":"ask","reason":"x"}' };
      const last = req.messages.at(-1)!;
      if (last.role === "tool") return { content: `ack: ${String(last.content).slice(0, 30)}` };
      return { toolCalls: [call("shell", { command: "npm publish" }, "c9")] };
    });
    const h = new Harness({ llm, models, store, runtime: rt });
    const run = store.startRun({ text: "publish" });
    const io = inlineIO({ maxIterations: 4, execute: (_n, i) => h.step(run.id, i) });
    io.waitForEvent = async () => ({ decision: "rejected" });
    await runPlan(io, { maxIterations: 4 });
    expect((rt.computer as any).commands).toEqual([]);
    expect(store.replies[0]).toContain("ack: Not executed");
  });

  it("gate skips no-op background wakes without a full turn", async () => {
    const store = new MemoryStore();
    const llm = new ScriptedLLM(() => ({ content: '{"proceed": false, "reason": "nothing new"}' }));
    const h = new Harness({ llm, models, store, runtime: runtime(store) });
    const run = store.startRun({ text: "", kind: "heartbeat" });
    const res = await runInline({ maxIterations: 5, execute: (_n, i) => h.step(run.id, i) });
    expect(res.status).toBe("skipped");
    expect(llm.calls.map((c) => c.model)).toEqual(["fast"]);
    expect(store.replies).toEqual([]);
  });

  it("background runs only reach the user through send_to_user", async () => {
    const store = new MemoryStore();
    const rt = runtime(store);
    const llm = new ScriptedLLM((_req, n) =>
      n === 0 ? { content: "thinking out loud", toolCalls: [call("send_to_user", { text: "Your digest is ready" }, "s1")] } : { content: "internal note" },
    );
    const h = new Harness({ llm, models, store, runtime: rt });
    const run = store.startRun({ text: "Send the morning digest", kind: "routine" });
    await runInline({ maxIterations: 5, execute: (_n, i) => h.step(run.id, i) });
    expect(rt.sent).toEqual(["Your digest is ready"]);
    expect(store.replies).toEqual([]);
    const internal = store.entries.find((e) => e.text === "internal note");
    expect(internal?.visible).toBe(false);
  });

  it("spawns a sub-agent with a fresh context", async () => {
    const store = new MemoryStore();
    store.append({ runId: null, thread: "dm", kind: "user", role: "user", text: "OLD SECRET CONTEXT", visible: true });
    const llm = new ScriptedLLM((req) => {
      const sys = String(req.messages[0].content);
      if (sys.includes("You are a sub-agent")) {
        expect(JSON.stringify(req.messages)).not.toContain("OLD SECRET CONTEXT");
        return { content: "found 3 results" };
      }
      const main = llm.calls.filter((c) => !String(c.messages[0].content).includes("You are a sub-agent")).length;
      if (main === 1) return { toolCalls: [call("tool_search", { query: "delegate subagent" }, "t1")] };
      if (main === 2) return { toolCalls: [call("spawn_subagent", { task: "research X" }, "t2")] };
      return { content: "summary for you" };
    });
    const h = new Harness({ llm, models, store, runtime: runtime(store) });
    const run = store.startRun({ text: "research X" });
    await runInline({ maxIterations: 6, execute: (_n, i) => h.step(run.id, i) });
    const res = store.entries.find((e) => e.toolName === "spawn_subagent");
    expect(res?.text).toContain("found 3 results");
    expect(store.replies).toEqual(["summary for you"]);
  });

  it("folds messages that arrive mid-run into the same run", async () => {
    const store = new MemoryStore();
    let injected = false;
    const llm = new ScriptedLLM((req, n) => {
      if (n === 0) return { toolCalls: [call("list_files", {}, "l1")] };
      return { content: JSON.stringify(req.messages).includes("also check B") ? "checked A and B" : "checked A" };
    });
    const h = new Harness({ llm, models, store, runtime: runtime(store) });
    const run = store.startRun({ text: "check A" });
    await runInline({
      maxIterations: 5,
      execute: async (name, i) => {
        if (name.startsWith("model-1") && !injected) {
          injected = true;
          store.events.push({ id: "e2", botId: bot.id, kind: "bot_message", priority: 70, dedupeKey: "e2", surface: "system", text: "also check B", thread: "dm", receivedAt: Date.now(), status: "pending", author: "scout" });
        }
        return h.step(run.id, i);
      },
    });
    expect(store.replies).toEqual(["checked A and B"]);
  });
});
