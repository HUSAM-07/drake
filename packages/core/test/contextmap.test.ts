import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "../src/context";
import { contextMap } from "../src/contextmap";
import { CORE_TOOL_NAMES } from "../src/harness/tools";
import { contextWindow } from "../src/models";
import type { TranscriptEntry } from "../src/types";
import { estimateTokens } from "../src/util";
import { bot, call } from "./fixtures";

let seq = 0;
const entry = (e: Partial<TranscriptEntry> & Pick<TranscriptEntry, "kind" | "role">): TranscriptEntry => ({ id: `e${++seq}`, botId: bot.id, thread: "dm", text: "", visible: true, createdAt: 1_700_000_000_000 + seq * 1000, ...e });

const prompt = {
  bot,
  coreMemory: [{ id: "m1", scope: "core" as const, content: "The human prefers short answers.", tags: [], createdAt: 1 }],
  skills: [{ name: "release-notes", description: "Write release notes from merged PRs" }],
  team: [{ handle: "scout", name: "Scout", role: "Research" }],
  connections: ["Google (a@b.c): Gmail (send only)"],
  project: { name: "Acme Webapp", description: "The customer app" },
};

describe("context map", () => {
  const ls = call("read_file", { path: "/workspace/src/payment.ts" }, "r1");
  const test1 = call("shell", { command: "pnpm test checkout" }, "s1");
  const test2 = call("shell", { command: "pnpm test checkout --watch=false" }, "s2");
  const history: TranscriptEntry[] = [
    entry({ kind: "user", role: "user", text: "Fix the checkout bug", wake: { kind: "user_message", surface: "web", at: 1 } }),
    entry({ kind: "tool_call", role: "assistant", text: "Looking at the payment code.", toolCalls: [ls] }),
    entry({ kind: "tool_result", role: "tool", text: "x".repeat(4000), toolCallId: "r1", toolName: "read_file" }),
    entry({ kind: "tool_call", role: "assistant", text: "", toolCalls: [test1] }),
    entry({ kind: "tool_result", role: "tool", text: "y".repeat(800), toolCallId: "s1", toolName: "shell" }),
    entry({ kind: "tool_call", role: "assistant", text: "", toolCalls: [test2] }),
    entry({ kind: "tool_result", role: "tool", text: "z".repeat(800), toolCallId: "s2", toolName: "shell" }),
    entry({ kind: "assistant", role: "assistant", text: "Fixed: coupons now apply after the seat multiplier." }),
  ];
  const map = contextMap({ prompt, model: "anthropic/claude-sonnet-4.5", tools: [...CORE_TOOL_NAMES, "gmail_send"], summary: "Earlier: set up the repo.", history, compactAt: 60_000, tz: "UTC" });
  const by = (id: string) => map.items.find((i) => i.id === id)!;

  it("measures the system prompt section by section, adding up to the real prompt", () => {
    const sections = ["system", "team", "project", "connections", "core", "skills"].map((id) => by(id)?.tokens ?? 0);
    expect(sections.every((t) => t > 0)).toBe(true);
    expect(sections.reduce((a, b) => a + b, 0)).toBe(estimateTokens(buildSystemPrompt(prompt)));
    expect(by("project").name).toBe("Project: Acme Webapp");
  });

  it("lists every tool it sends, with icons", () => {
    expect(by("tools").tools?.map((t) => t.name)).toContain("gmail_send");
    expect(by("tools").tools?.find((t) => t.name === "gmail_send")?.service).toBe("gmail");
  });

  it("groups files and repeated commands, and counts chat turns", () => {
    const file = by("file:/workspace/src/payment.ts");
    expect(file).toMatchObject({ kind: "file", name: "payment.ts", label: "File" });
    expect(file.tokens).toBeGreaterThan(1000);
    expect(file.detail).toMatch(/^read at \d\d:\d\d$/);
    expect(by("shell:pnpm test")).toMatchObject({ kind: "result", name: "pnpm test · 2×", detail: expect.stringMatching(/^2 calls, last at/) });
    expect(by("chat").detail).toBe("3 turns with you and the agent");
    expect(by("summary").kind).toBe("memory");
  });

  it("orders the map like the harness builds the call, and knows the window", () => {
    expect(map.items.slice(0, 2).map((i) => i.id)).toEqual(["system", "tools"]);
    const kinds = map.items.map((i) => i.kind);
    expect(kinds.indexOf("file")).toBeLessThan(kinds.indexOf("chat"));
    expect(kinds.indexOf("chat")).toBeLessThan(kinds.indexOf("result"));
    expect(map.used).toBe(map.items.reduce((n, i) => n + i.tokens, 0));
    expect(map.window).toBe(200_000);
    expect(map.modelLabel).toBe("Sonnet 4.5");
    expect(contextWindow("google/gemini-2.5-pro")).toBe(1_000_000);
    expect(contextWindow("openai/gpt-5.1")).toBe(400_000);
  });
});
