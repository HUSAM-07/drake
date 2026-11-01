// The task page's logic: timeline, stage strip, diff sources and files, checks order, findings by
// file, activity per turn, tab badges and the first tab.
import { describe, expect, it } from "vitest";
import type { CodeFinding, TurnRecord } from "@shipwith/core";
import { taskState } from "../../../../test/fixtures";
import { activityByTurn, appendActivity, builderPick, checkRows, defaultTab, diffSources, feedbackText, findingsByFile, splitDiff, stageStrip, tabBadges, timeline, visibleFiles } from "./task.logic";

const turn = (over: Partial<TurnRecord> & { id: string }): TurnRecord => ({ purpose: "build", attempt: 1, status: "completed", startedAt: 0, ...over });
const finding = (over: Partial<CodeFinding> & { id: string }): CodeFinding => ({ kind: "code", severity: "minor", file: "a.ts", line: 1, title: "t", body: "b", confidence: "high", raisedBy: ["GPT"], round: 1, status: "open", ...over });

describe("timeline", () => {
  it("turns the event log into items, each linked to its tab", () => {
    const s = taskState({ stage: "human_review", turns: [turn({ id: "t1", purpose: "draft", label: "Claude Max · opus" }), turn({ id: "t2", purpose: "fix", reason: "ci", status: "failed", error: "boom" }), turn({ id: "t3", purpose: "council_review" })] });
    const items = timeline(s, [
      { seq: 1, type: "turn.queued", data: { turn: { id: "t1" } }, at: 1 },
      { seq: 2, type: "turn.queued", data: { turn: { id: "t3" } }, at: 2 },
      { seq: 3, type: "council.round_started", data: { round: 1, pending: ["cr1-0", "t3"] }, at: 3 },
      { seq: 4, type: "failover", data: { from: "Claude Max", reason: "usage limit" }, at: 4 },
      { seq: 5, type: "checks.verified", data: { checks: [{ exitCode: 0 }, { exitCode: 1 }] }, at: 5 },
      { seq: 6, type: "pr.linked", data: { number: 7, existing: false }, at: 6 },
      { seq: 7, type: "turn.queued", data: { turn: { id: "t2" } }, at: 7 },
      { seq: 8, type: "review.round_finished", data: { round: 1, clean: true }, at: 8 },
    ]);
    expect(items.map((i) => [i.title, i.status, i.tab])).toEqual([
      ["Drafted the spec", "done", "spec"],
      ["Council round 1", "done", "spec"],
      ["Failed over", "done", "activity"],
      ["1 check failed", "failed", "checks"],
      ["Opened PR #7", "done", "changes"],
      ["Fix: CI failed", "failed", "activity"],
      ["AI review round 1", "done", "review"],
    ]);
    expect(items[0].detail).toBe("Claude Max · opus");
    expect(items[5].detail).toBe("boom");
  });

  it("the stage strip marks done, current and failed stages", () => {
    expect(stageStrip(taskState({ stage: "ai_review" })).map((x) => x.status)).toEqual(["done", "done", "active", "pending", "pending"]);
    expect(stageStrip(taskState({ stage: "failed", failedStage: "verifying" })).map((x) => x.status)).toEqual(["done", "failed", "pending", "pending", "pending"]);
    expect(stageStrip(taskState({ stage: "settled" })).map((x) => x.status)).toEqual(["done", "done", "done", "done", "done"]);
  });
});

const DIFF = `diff --git a/src/dark.ts b/src/dark.ts
new file mode 100644
--- /dev/null
+++ b/src/dark.ts
@@ -0,0 +1,2 @@
+export const dark = true;
+export const on = () => {};
diff --git a/src/dark.test.ts b/src/dark.test.ts
--- a/src/dark.test.ts
+++ b/src/dark.test.ts
@@ -1,1 +1,1 @@
-it("x", () => {});
+it("y", () => {});
diff --git a/index.html b/index.html
--- a/index.html
+++ b/index.html
@@ -1,1 +1,1 @@
-<h1>Todo</h1>
+  <h1>Todo</h1>
`;

describe("changes", () => {
  it("offers all changes, the latest turn, each turn and each commit", () => {
    expect(diffSources([])).toEqual([{ value: "all", label: "All changes" }]);
    expect(diffSources([{ id: "t3", sha: "abcdef1234", purpose: "build", summary: null }, { id: "t7", sha: "9876543210", purpose: "fix", summary: null }]).map((o) => o.label)).toEqual(["All changes", "Latest turn", "Turn 1: build", "Turn 2: fix", "Commit abcdef1", "Commit 9876543"]);
  });

  it("splits a diff per file with counts, status, test and whitespace flags", () => {
    const files = splitDiff(DIFF);
    expect(files.map((f) => [f.path, f.status, f.added, f.removed, f.isTest, f.whitespaceOnly])).toEqual([
      ["src/dark.ts", "added", 2, 0, false, false],
      ["src/dark.test.ts", "modified", 1, 1, true, false],
      ["index.html", "modified", 1, 1, false, true],
    ]);
    expect(files[0].patch.startsWith("@@ -0,0 +1,2 @@")).toBe(true);
    expect(visibleFiles(files, { hideTests: true, hideWhitespace: true }).map((f) => f.path)).toEqual(["src/dark.ts"]);
  });

  it("line comments become part of the feedback, after the note", () => {
    expect(feedbackText(" Use the brand colour ", [{ path: "a.ts", line: 3, text: "rename" }])).toBe("Use the brand colour\n- a.ts:3: rename");
    expect(feedbackText("", [{ path: "a.ts", line: 3, text: "rename" }])).toBe("- a.ts:3: rename");
  });
});

describe("checks, findings, activity, tabs", () => {
  it("failures first, from verify and GitHub alike", () => {
    const s = taskState({ checks: [{ name: "test", command: "pnpm test", exitCode: 0, durationMs: 1200, tail: "" }, { name: "lint", command: "pnpm lint", exitCode: 1, durationMs: 300, tail: "error" }], ci: [{ name: "ci", required: true, status: "pending", url: "u" }] });
    expect(checkRows(s).map((r) => [r.name, r.status, r.source])).toEqual([["lint", "failed", "verify"], ["ci", "running", "ci"], ["test", "passed", "verify"]]);
  });

  it("findings group by file, files with open blockers first", () => {
    const g = findingsByFile([finding({ id: "1", file: "b.ts", severity: "minor" }), finding({ id: "2", file: "a.ts", severity: "blocker", status: "fixed" }), finding({ id: "3", file: "c.ts", severity: "blocker" }), finding({ id: "4", file: "c.ts", severity: "nit", line: 0 })]);
    expect(g.map((x) => [x.file, x.findings.map((f) => f.id)])).toEqual([["c.ts", ["3", "4"]], ["b.ts", ["1"]], ["a.ts", ["2"]]]);
  });

  it("activity folds each item to its latest state, per turn, with usage", () => {
    const s = taskState({ turns: [turn({ id: "t1", purpose: "draft", status: "running", label: "Claude" })] });
    let a = [
      { seq: 1, turnId: "t1", event: { type: "item.updated" as const, id: "i1", kind: "command" as const, name: "Bash", detail: "ls", status: "running" as const }, at: 1 },
      { seq: 2, turnId: "t1", event: { type: "usage.updated" as const, tokensIn: 1000, tokensOut: 200, cachedTokens: 0, costUsd: 0.01 }, at: 2 },
    ];
    a = appendActivity(a, "t1", { type: "item.updated", id: "i1", kind: "command", name: "Bash", detail: "ls", status: "done" }) as typeof a;
    expect(appendActivity(a, "t1", { type: "output.delta", itemId: "i1", delta: "x" })).toBe(a);
    const out = activityByTurn(s, a);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ title: "Drafted the spec", label: "Claude", status: "active", usage: { tokensIn: 1000, tokensOut: 200, costUsd: 0.01 } });
    expect(out[0].rows).toEqual([{ key: "i1", event: expect.objectContaining({ status: "done" }) }]);
  });

  it("keeps one row per streaming message: each draft replaces the last, in place", () => {
    const msg = (text: string, done: boolean) => ({ type: "message.updated" as const, id: "m1", text, done });
    let a = appendActivity([], "t1", msg("Look", false));
    a = appendActivity(a, "t1", { type: "item.updated", id: "i1", kind: "command", name: "Bash", detail: "ls", status: "running" });
    a = appendActivity(a, "t1", msg("Looking", false));
    a = appendActivity(a, "t1", msg("Looking good.", true));
    expect(a.map((r) => r.event.type)).toEqual(["message.updated", "item.updated"]);
    expect(a[0].event).toEqual(msg("Looking good.", true));
    // A finished message isn't replaced: a later one with the same id (a retry) is its own row.
    expect(appendActivity(a, "t1", msg("Again", false))).toHaveLength(3);
  });

  it("badges count what needs attention; the first tab is where the person acts", () => {
    const s = taskState({ stage: "spec_approval", questions: [{ id: "Q1", question: "?", why: "", source: "GPT" }], findings: [finding({ id: "1" })] });
    expect(tabBadges(s)).toEqual({ spec: { count: 1, tone: "warn" }, review: { count: 1, tone: "info" } });
    expect(defaultTab(s)).toBe("spec");
    expect(defaultTab(taskState({ stage: "human_review" }))).toBe("review");
    expect(defaultTab(taskState({ stage: "failed", failedStage: "verifying" }))).toBe("checks");
    expect(defaultTab(taskState({ stage: "monitoring" }))).toBe("preview");
  });
});

describe("builder picker", () => {
  it("shows the person's pick, else what the builder role last ran on, and locks once the task ends", () => {
    expect(builderPick(taskState())).toEqual({ value: [], chosen: false, editable: true });
    const ran = taskState({ stage: "human_review", turns: [turn({ id: "t1", purpose: "prepare", connectionId: "con_a", model: "x" }), turn({ id: "t2", connectionId: "con_b", model: "opus" }), turn({ id: "t3", purpose: "verify", connectionId: "con_c", model: "y" })] });
    expect(builderPick(ran)).toEqual({ value: [{ connectionId: "con_b", model: "opus" }], chosen: false, editable: true });
    expect(builderPick({ ...ran, builder: { connectionId: "con_d", model: "gpt-5.5" } })).toEqual({ value: [{ connectionId: "con_d", model: "gpt-5.5" }], chosen: true, editable: true });
    expect(builderPick({ ...ran, stage: "settled" }).editable).toBe(false);
  });
});
