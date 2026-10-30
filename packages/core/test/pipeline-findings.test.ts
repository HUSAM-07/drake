// Findings: reviewer JSON is validated, merged and deduped across reviewers, disputes carry across
// rounds, and code findings land on the diff's lines (out-of-hunk ones go to the summary).
import { describe, expect, it } from "vitest";
import { acceptanceCriteria, applyResponses, blockers, fallbackGuide, mergeFindings, parseCodeReview, parseGuide, parseHunks, parseResponses, parseSpecReview, pickReviewers, placeFindings, reviewBody, reviewMarker, vendorOf, type CodeFinding, type SpecFinding } from "../src";

const DIFF = `diff --git a/index.html b/index.html
--- a/index.html
+++ b/index.html
@@ -1,2 +1,4 @@
 <h1>Todo</h1>
+<button id="dark">Dark</button>
+<script src="dark.js"></script>
 <ul></ul>
diff --git a/dark.js b/dark.js
new file mode 100644
--- /dev/null
+++ b/dark.js
@@ -0,0 +1,3 @@
+const b = document.getElementById("dark");
+b.onclick = () => document.body.classList.toggle("dark");
+// TODO: remember the choice
diff --git a/old.txt b/old.txt
deleted file mode 100644
--- a/old.txt
+++ /dev/null
@@ -1 +0,0 @@
-gone
`;

describe("parsing reviews", () => {
  it("a council review: fenced or bare JSON; bad entries are dropped, not the review", () => {
    const r = parseSpecReview("Here you go:\n```json\n" + JSON.stringify({ verdict: "revise", findings: [{ severity: "blocker", section: "Changes", problem: "No persistence", proposal: "localStorage" }, { severity: "huge", problem: "" }, { severity: "weird", section: "", problem: "Vague" }], questions: [{ question: "System theme?", why: "product" }, { question: "" }] }) + "\n```");
    expect(r?.verdict).toBe("revise");
    expect(r?.findings).toEqual([
      { kind: "spec", id: "f1", severity: "blocker", section: "Changes", problem: "No persistence", proposal: "localStorage" },
      { kind: "spec", id: "f3", severity: "minor", section: "General", problem: "Vague", proposal: "" },
    ]);
    expect(r?.questions).toEqual([{ id: "q1", question: "System theme?", why: "product" }]);
  });

  it("prose or the wrong shape isn't a review", () => {
    expect(parseSpecReview("LGTM!")).toBeNull();
    expect(parseSpecReview('{"findings": []}')).toBeNull();
    expect(parseCodeReview("nope")).toBeNull();
  });

  it("a code review: paths normalised, lines checked, verdict inferred from findings", () => {
    const r = parseCodeReview(JSON.stringify({ findings: [{ severity: "major", file: "./dark.js", line: "3", title: "Not persisted", body: "x" }, { file: "a.js", line: -2, title: "t", body: "" }, { title: "no file" }] }));
    expect(r?.verdict).toBe("revise");
    expect(r?.findings.map((f) => [f.file, f.line, f.confidence])).toEqual([["dark.js", 3, "medium"], ["a.js", 0, "medium"]]);
  });

  it("writer responses come out of the reply, which keeps only the spec", () => {
    const r = parseResponses('# Spec\n\nBody\n<responses>\n{"responses":[{"id":"S1","status":"disputed","note":"Out of scope"},{"id":"S2"}]}\n</responses>');
    expect(r.body).toBe("# Spec\n\nBody");
    expect(r.responses).toEqual([{ id: "S1", status: "disputed", note: "Out of scope" }, { id: "S2", status: "fixed", note: "" }]);
    expect(parseResponses("just a spec")).toEqual({ body: "just a spec", responses: [] });
  });
});

describe("merge and dedupe", () => {
  const spec = (over: Partial<SpecFinding>): Omit<SpecFinding, "raisedBy" | "round" | "status"> => ({ kind: "spec", id: "x", severity: "minor", section: "Changes", problem: "p", proposal: "", ...over });

  it("same section + overlapping quote, or near-identical wording, is one finding with both reviewers", () => {
    const out = mergeFindings<SpecFinding>([], [
      { finding: spec({ severity: "major", quote: "a toggle button", problem: "The button has no label" }), by: "GPT" },
      { finding: spec({ severity: "blocker", quote: "toggle button", problem: "Inaccessible control" }), by: "Gemini" },
      { finding: spec({ section: "Testing", problem: "There is no test plan for the persistence of dark mode" }), by: "GPT" },
      { finding: spec({ section: "Test plan", problem: "No test plan for persistence of the dark mode" }), by: "Gemini" },
      { finding: spec({ section: "Risks", problem: "Unrelated" }), by: "Gemini" },
    ], 1, "S");
    expect(out.map((f) => [f.id, f.severity, f.raisedBy])).toEqual([["S1", "blocker", ["GPT", "Gemini"]], ["S2", "minor", ["GPT", "Gemini"]], ["S3", "minor", ["Gemini"]]]);
  });

  it("a blocker raised by one reviewer stays a blocker; a re-raised fixed finding reopens", () => {
    let fs = mergeFindings<SpecFinding>([], [{ finding: spec({ severity: "blocker", problem: "Data loss on migration" }), by: "GPT" }], 1, "S");
    expect(blockers(fs)).toHaveLength(1);
    fs = applyResponses(fs, [{ id: "S1", status: "fixed", note: "Backfill added" }]);
    expect(blockers(fs)).toHaveLength(0);
    fs = mergeFindings(fs, [{ finding: spec({ severity: "blocker", problem: "Data loss on migration" }), by: "GPT" }], 2, "S");
    expect(fs).toHaveLength(1);
    expect(fs[0]).toMatchObject({ status: "open", round: 2 });
  });

  it("a disputed blocker is still unresolved (it goes to the next round with the reason)", () => {
    const fs = applyResponses(mergeFindings<SpecFinding>([], [{ finding: spec({ severity: "blocker" }), by: "GPT" }], 1, "S"), [{ id: "S1", status: "disputed", note: "Not needed" }]);
    expect(fs[0]).toMatchObject({ status: "disputed", response: "Not needed" });
    expect(blockers(fs)).toHaveLength(1);
  });
});

describe("diff placement", () => {
  it("parses new-side hunks per file; deleted files have none", () => {
    expect(parseHunks(DIFF)).toEqual([{ file: "index.html", start: 1, end: 4 }, { file: "dark.js", start: 1, end: 3 }]);
  });

  it("a finding on a changed line is inline; anything else goes to the summary", () => {
    const f = (file: string, line: number): CodeFinding => ({ kind: "code", id: `${file}${line}`, severity: "major", file, line, title: "t", body: "b", confidence: "high", raisedBy: ["GPT"], round: 1, status: "open" });
    const placed = placeFindings([f("dark.js", 3), f("dark.js", 9), f("README.md", 1), f("index.html", 0)], DIFF);
    expect(placed.map((x) => x.outOfHunk)).toEqual([false, true, true, true]);
    const { body, comments } = reviewBody(1, placed, reviewMarker("task_1", "r1"), "Mostly fine.");
    expect(comments).toEqual([{ path: "dark.js", line: 3, side: "RIGHT", body: expect.stringContaining("**Major: t**") }]);
    expect(body).toMatch(/Not on a changed line/);
    expect(body).toMatch(/`README\.md:1`/);
    expect(body).toMatch(/<!-- shipwith:review task_1 r1 -->/);
  });
});

describe("the review guide", () => {
  it("places every changed file exactly once, filling in any the model left out", () => {
    const g = parseGuide(JSON.stringify({ summary: "Dark mode", stops: [{ file: "dark.js", startLine: 1, endLine: 3, why: "The logic", attention: "product" }, { file: "dark.js", startLine: 2, why: "dup" }, { file: "nope.ts", why: "not changed" }], notes: ["a", "b", "c", "d"] }), DIFF, "sha1");
    expect(g?.stops.map((s) => s.file)).toEqual(["dark.js", "index.html"]);
    expect(g?.stops[0].attention).toBe("product");
    expect(g?.notes).toHaveLength(3);
  });

  it("without a model: one stop per file, in diff order", () => {
    expect(fallbackGuide(DIFF, "s").stops).toEqual([
      { file: "index.html", startLine: 1, endLine: 4, why: "Changed in this pull request." },
      { file: "dark.js", startLine: 1, endLine: 3, why: "Changed in this pull request." },
    ]);
  });
});

describe("acceptance criteria and council diversity", () => {
  it("reads the bullets (and checkboxes) under the heading", () => {
    expect(acceptanceCriteria("# S\n## Acceptance criteria\n- One\n* [x] Two\n1. Three\n\n## Test plan\n- not this")).toEqual(["One", "Two", "Three"]);
    expect(acceptanceCriteria("# S\nno criteria")).toEqual([]);
  });

  it("vendors come from the driver, the flavor, or a router's model prefix", () => {
    expect(vendorOf("claude-code", null, "opus")).toBe("anthropic");
    expect(vendorOf("codex", null, "gpt-5.5")).toBe("openai");
    expect(vendorOf("openai-compatible", "google", "gemini-3-pro")).toBe("google");
    expect(vendorOf("openrouter", null, "x-ai/grok-5")).toBe("xai");
    expect(vendorOf("openai-compatible", "custom", "claude-sonnet-5-5")).toBe("anthropic");
  });

  it("reviewers come from other vendors, one each; a single vendor gets one reviewer and a note", () => {
    const c = (vendor: string, model: string) => ({ connectionId: `con_${vendor}_${model}`, model, label: model, vendor, family: "api" as const });
    expect(pickReviewers([c("anthropic", "sonnet"), c("openai", "gpt"), c("openai", "o5"), c("google", "gemini")], { vendor: "anthropic", model: "opus" }).reviewers.map((r) => r.model)).toEqual(["gpt", "gemini"]);
    const one = pickReviewers([c("anthropic", "opus"), c("anthropic", "sonnet")], { vendor: "anthropic", model: "opus" });
    expect(one.reviewers.map((r) => r.model)).toEqual(["sonnet"]);
    expect(one.note).toMatch(/isn't cross-vendor/);
    expect(pickReviewers([], null).reviewers).toEqual([]);
  });
});
