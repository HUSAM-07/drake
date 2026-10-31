// decide(): (state, command) → (events, effects), as table tests over the stage machine, plus a
// walk from a new task to settled. Pure: no clock but the command's `at`, so every case is exact.
import { describe, expect, it } from "vitest";
import { DEFAULT_AUTONOMY, decide, evolve, mergeGate, primaryAction, replay, type Command, type CommandBody, type Decision, type Effect, type ReviewerRef, type TaskConfig, type TaskState } from "../src";

const config = (over: Partial<TaskConfig> = {}): TaskConfig => ({ repo: "acme/todo", baseBranch: "main", branch: "shipwith/dark-mode-abc123", autonomy: DEFAULT_AUTONOMY, deploy: "none", setup: null, checks: null, monitorWindowMin: 30, ...over });
const R1: ReviewerRef = { connectionId: "con_openai", model: "gpt-5.5", label: "OpenAI · GPT-5.5", vendor: "openai", family: "api" };
const R2: ReviewerRef = { connectionId: "con_google", model: "gemini-3-pro", label: "Gemini 3 Pro", vendor: "google", family: "api" };
const SPEC = "# Spec: Add dark mode\n\n## Summary\nA toggle.\n\n## Acceptance criteria\n- The page has a dark mode toggle.\n- The choice is remembered.";

let n = 0;
const cmd = (body: CommandBody, at = 1_000_000 + n): Command => ({ ...body, id: `cmd${++n}`, at } as Command);

/** A task driven through commands, committing each decision like the SpecTask does. */
class Task {
  state: TaskState | null = null;
  last: Decision = { events: [], effects: [] };
  log: { type: string; data: Record<string, unknown>; at: number }[] = [];
  send(body: CommandBody, at?: number): Decision {
    const c = cmd(body, at);
    const d = decide(this.state, c);
    this.last = d;
    if (d.error) return d;
    for (const e of d.events) {
      this.state = this.state || e.type === "task.created" ? evolve(this.state ?? (e.data.task as TaskState), e, c.at) : this.state;
      this.log.push({ ...e, at: c.at });
    }
    return d;
  }
  get s(): TaskState {
    return this.state!;
  }
  effects<T extends Effect["type"]>(type: T): Extract<Effect, { type: T }>[] {
    return this.last.effects.filter((e): e is Extract<Effect, { type: T }> => e.type === type);
  }
  /** The last decision's dispatched job (exactly one expected). */
  job() {
    const jobs = this.effects("job.dispatch");
    expect(jobs).toHaveLength(1);
    return jobs[0].job;
  }
  finish(outcome: Extract<CommandBody, { type: "turn.finished" }>["outcome"], turnId = this.s.activeTurn!) {
    return this.send({ type: "turn.finished", turnId, outcome });
  }
}

function created(over: Partial<TaskConfig> = {}): Task {
  const t = new Task();
  t.send({ type: "task.create", task: { id: "task_1", accountId: "acc_1", projectId: "prj_1", title: "Add dark mode", body: "A toggle in the header.", docs: [], config: config(over) } });
  return t;
}

const councilReply = (findings: unknown[] = [], questions: unknown[] = [], close: string[] = []) => JSON.stringify({ verdict: findings.length ? "revise" : "approve", findings, questions, close });
const blocker = { id: "f1", severity: "blocker", section: "Changes", problem: "The toggle state is never persisted", proposal: "Store it in localStorage" };

/** A task whose spec is waiting for approval after a clean one-reviewer council. */
function atApproval(over: Partial<TaskConfig> = {}): Task {
  const t = created(over);
  t.finish({ ok: true, text: SPEC });
  t.send({ type: "reviewers.picked", kind: "spec", reviewers: [R1] });
  t.send({ type: "llm.finished", callId: "cr1-0", ok: true, text: councilReply() });
  return t;
}

/** A task with an open PR whose AI review came back clean, now in human review. */
function inHumanReview(over: Partial<TaskConfig> = {}): Task {
  const t = atApproval(over);
  t.send({ type: "spec.approve" });
  t.finish({ ok: true });
  t.finish({ ok: true, sha: "a".repeat(40), text: "Added the toggle." });
  t.finish({ ok: true, checks: [{ name: "test", command: "pnpm test", exitCode: 0, durationMs: 10, tail: "" }] });
  t.send({ type: "pr.opened", number: 7, url: "https://github.example/acme/todo/pull/7", headSha: "a".repeat(40), existing: false });
  t.send({ type: "reviewers.picked", kind: "code", reviewers: [R1] });
  t.send({ type: "llm.finished", callId: "rr1-0", ok: true, text: JSON.stringify({ verdict: "approve", summary: "Looks right.", findings: [] }) });
  return t;
}

const greenRead = (sha = "a".repeat(40)): CommandBody => ({ type: "watch.read", detail: { headSha: sha, state: "open", merged: false, mergeable: true, checks: [{ name: "ci", required: true, status: "success", url: "https://ci/1" }] }, remarks: [], fingerprint: "fp1" });

describe("creating and drafting", () => {
  it("a new task drafts its spec with the spec.writer role", () => {
    const t = created();
    expect(t.s.stage).toBe("drafting");
    const job = t.job();
    expect(job).toMatchObject({ purpose: "draft", role: "spec.writer", op: "spec" });
    expect(job.prompt).toMatch(/Task: Add dark mode/);
    expect(t.last.events.map((e) => e.type)).toEqual(["task.created", "stage.changed", "turn.queued"]);
  });

  it("creating it twice is refused", () => {
    const t = created();
    expect(t.send({ type: "task.create", task: { ...t.s, config: t.s.config } }).error).toMatch(/^\[exists\]/);
  });

  it("the draft goes to the council, which picks reviewers first", () => {
    const t = created();
    t.finish({ ok: true, text: SPEC });
    expect(t.s).toMatchObject({ stage: "council", spec: SPEC, specVersion: 1 });
    expect(t.effects("reviewers.pick")).toEqual([{ type: "reviewers.pick", kind: "spec" }]);
  });

  it("an empty draft fails the task", () => {
    const t = created();
    t.finish({ ok: true, text: "  " });
    expect(t.s).toMatchObject({ stage: "failed", failedStage: "drafting", error: "The writer returned an empty spec" });
    expect(t.effects("notify")[0].kind).toBe("coding.failed");
  });
});

describe("the council", () => {
  it("with no reviewer connected it's skipped (not clean) and the spec goes to a human", () => {
    const t = created({ autonomy: { ...DEFAULT_AUTONOMY, specApproval: "auto_when_council_clean" } });
    t.finish({ ok: true, text: SPEC });
    t.send({ type: "reviewers.picked", kind: "spec", reviewers: [], note: "No reviewer is connected" });
    expect(t.s.stage).toBe("spec_approval");
    expect(t.s.council.clean).toBe(false);
  });

  it("api reviewers are called from the server; agent reviewers run as plan-mode jobs", () => {
    const t = created();
    t.finish({ ok: true, text: SPEC });
    const agent: ReviewerRef = { ...R2, connectionId: "con_codex", family: "agent", vendor: "openai" };
    t.send({ type: "reviewers.picked", kind: "spec", reviewers: [R1, agent] });
    expect(t.effects("llm.call")).toHaveLength(1);
    expect(t.effects("llm.call")[0]).toMatchObject({ callId: "cr1-0", reviewer: R1, round: 1 });
    expect(t.job()).toMatchObject({ purpose: "council_review", op: "review", reviewer: agent });
    expect(t.s.council.pending).toEqual(["cr1-0", "t2"]);
  });

  it("an estimate over the project's budget asks first", () => {
    const t = created();
    t.finish({ ok: true, text: SPEC });
    t.send({ type: "reviewers.picked", kind: "spec", reviewers: [R1], estimateUsd: 5 });
    expect(t.s.council.budgetAsk).toEqual({ estimateUsd: 5 });
    expect(t.effects("llm.call")).toHaveLength(0);
    expect(primaryAction(t.s).kind).toBe("confirm_council");
    t.send({ type: "council.confirm" });
    expect(t.effects("llm.call")).toHaveLength(1);
  });

  it("blockers send the spec back to the writer, then a re-review closes them", () => {
    const t = created();
    t.finish({ ok: true, text: SPEC });
    t.send({ type: "reviewers.picked", kind: "spec", reviewers: [R1, R2] });
    t.send({ type: "llm.finished", callId: "cr1-0", ok: true, text: councilReply([blocker]) });
    expect(t.last.effects).toHaveLength(0); // waits for the second reviewer
    t.send({ type: "llm.finished", callId: "cr1-1", ok: true, text: councilReply([{ ...blocker, id: "x9", problem: "The toggle state is never persisted across reloads" }]) });
    // Two reviewers, one issue: deduped, both credited.
    const f = t.s.findings.filter((x) => x.kind === "spec");
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ id: "S1", severity: "blocker", status: "open", raisedBy: [R1.label, R2.label] });
    const revise = t.job();
    expect(revise).toMatchObject({ purpose: "revise", role: "spec.writer" });
    expect(revise.prompt).toMatch(/^Revise this spec/);
    expect(revise.prompt).toMatch(/\[S1\]/);
    t.finish({ ok: true, text: `${SPEC}\n- Persisted in localStorage.\n<responses>{"responses":[{"id":"S1","status":"fixed","note":"Now in localStorage"}]}</responses>` });
    expect(t.s.spec).not.toMatch(/responses/);
    expect(t.s.findings[0]).toMatchObject({ status: "fixed", response: "Now in localStorage", fixedIn: 2 });
    expect(t.effects("llm.call").map((e) => e.round)).toEqual([2, 2]);
    // The re-review sees the writer's claim and can close it (a regression: it used to be hidden, re-raised and reopened).
    expect(t.effects("llm.call")[0].prompt).toMatch(/This is round 2[\s\S]*\[S1\][\s\S]*writer \(fixed\): Now in localStorage/);
    t.send({ type: "llm.finished", callId: "cr2-0", ok: true, text: councilReply([], [], ["S1"]) });
    t.send({ type: "llm.finished", callId: "cr2-1", ok: true, text: councilReply() });
    expect(t.s).toMatchObject({ stage: "spec_approval", council: { clean: true, round: 2 } });
    expect(t.s.findings[0]).toMatchObject({ status: "fixed", verified: true });
  });

  it("a blocker still disputed after three rounds becomes a question for the human", () => {
    const t = created();
    t.finish({ ok: true, text: SPEC });
    t.send({ type: "reviewers.picked", kind: "spec", reviewers: [R1] });
    for (let round = 1; round <= 3; round++) {
      t.send({ type: "llm.finished", callId: `cr${round}-0`, ok: true, text: councilReply([blocker]) });
      if (round < 3) t.finish({ ok: true, text: `${SPEC}\n<responses>{"responses":[{"id":"S1","status":"disputed","note":"Out of scope"}]}</responses>` });
    }
    expect(t.s.stage).toBe("spec_approval");
    expect(t.s.council.clean).toBe(false);
    const q = t.s.questions.find((x) => x.source === "dispute")!;
    expect(q.why).toMatch(/disputes it: Out of scope/);
    expect(t.send({ type: "spec.approve" }).error).toMatch(/^\[questions_open\] Answer or skip 1 question first/);
    t.send({ type: "question.answer", questionId: q.id, skip: true });
    t.send({ type: "spec.approve" });
    expect(t.s.stage).toBe("preparing");
  });

  it("a reviewer whose reply isn't a review doesn't block the round", () => {
    const t = created();
    t.finish({ ok: true, text: SPEC });
    t.send({ type: "reviewers.picked", kind: "spec", reviewers: [R1, R2] });
    t.send({ type: "llm.finished", callId: "cr1-0", ok: true, text: "Looks fine to me!" });
    t.send({ type: "llm.finished", callId: "cr1-1", ok: false, error: "429" });
    expect(t.s.stage).toBe("spec_approval");
    expect(t.s.council.clean).toBe(false);
  });

  it("questions from reviewers gate approval; a duplicate question is asked once", () => {
    const t = created();
    t.finish({ ok: true, text: SPEC });
    t.send({ type: "reviewers.picked", kind: "spec", reviewers: [R1, R2] });
    const q = { id: "q1", question: "Should the dark mode follow the system setting?", why: "Product choice" };
    t.send({ type: "llm.finished", callId: "cr1-0", ok: true, text: councilReply([], [q]) });
    t.send({ type: "llm.finished", callId: "cr1-1", ok: true, text: councilReply([], [{ ...q, id: "z" }]) });
    expect(t.s.questions).toHaveLength(1);
    expect(primaryAction(t.s)).toMatchObject({ kind: "answer_questions", label: "Answer 1 question" });
    t.send({ type: "question.answer", questionId: "Q1", answer: "Yes, by default" });
    expect(primaryAction(t.s).kind).toBe("approve_spec");
  });

  it("auto-approves when the project allows it and the council was clean", () => {
    const t = atApproval({ autonomy: { ...DEFAULT_AUTONOMY, specApproval: "auto_when_council_clean" } });
    expect(t.s.stage).toBe("preparing");
    expect(t.log.find((e) => e.type === "spec.approved")?.data.by).toBe("policy");
  });
});

describe("spec approval", () => {
  it("edits are versioned; a stale save is refused", () => {
    const t = atApproval();
    expect(t.send({ type: "spec.edit", spec: "x", baseVersion: 0 }).error).toMatch(/^\[conflict\]/);
    t.send({ type: "spec.edit", spec: `${SPEC}\n- Edited.`, baseVersion: 1 });
    expect(t.s.specVersion).toBe(2);
  });

  it("asking for changes redrafts with the feedback, then comes back for approval", () => {
    const t = atApproval();
    t.send({ type: "spec.request_changes", feedback: "Mention the keyboard shortcut" });
    expect(t.s.stage).toBe("drafting");
    expect(t.job().prompt).toMatch(/Feedback:\nMention the keyboard shortcut/);
    t.finish({ ok: true, text: `${SPEC}\n- Shortcut: D.` });
    expect(t.s).toMatchObject({ stage: "spec_approval", specVersion: 2 });
  });

  it("approval prepares the worktree with the project's setup command", () => {
    const t = atApproval({ setup: "pnpm i" });
    t.send({ type: "spec.approve" });
    expect(t.job()).toMatchObject({ purpose: "prepare", op: "prepare", setup: "pnpm i", role: "code.builder" });
  });

  it("a person's commands are refused outside their stage", () => {
    const t = created();
    expect(t.send({ type: "spec.approve" }).error).toMatch(/^\[bad_stage\]/);
    expect(t.send({ type: "merge.request" }).error).toMatch(/^\[gate\] There's no pull request yet/);
    expect(t.send({ type: "settle" }).error).toMatch(/^\[bad_stage\]/);
  });

  it("a person can pick the builder (or go back to the role) until the task ends; no effect runs", () => {
    const t = atApproval();
    t.send({ type: "builder.set", builder: { connectionId: "con_claude", model: "opus", options: [{ id: "effort", value: "high" }] } });
    expect(t.last.effects).toEqual([]);
    expect(t.s.builder).toEqual({ connectionId: "con_claude", model: "opus", options: [{ id: "effort", value: "high" }] });
    expect(t.send({ type: "builder.set", builder: { connectionId: "con_claude", model: "" } }).error).toMatch(/^\[bad_request\]/);
    t.send({ type: "builder.set", builder: null });
    expect(t.s.builder).toBeNull();
    t.send({ type: "cancel" });
    expect(t.send({ type: "builder.set", builder: null }).error).toMatch(/^\[bad_stage\]/);
  });
});

describe("build and verify", () => {
  const building = () => {
    const t = atApproval({ checks: [{ name: "test", command: "pnpm test" }] });
    t.send({ type: "spec.approve" });
    t.finish({ ok: true });
    return t;
  };

  it("the build prompt carries the acceptance criteria as a checklist", () => {
    const t = building();
    const job = t.job();
    expect(job).toMatchObject({ purpose: "build", op: "build" });
    expect(job.prompt).toMatch(/- \[ \] The page has a dark mode toggle\./);
    expect(job.prompt).toMatch(/report_acceptance/);
  });

  it("setup failures retry twice, then fail the stage", () => {
    const t = atApproval();
    t.send({ type: "spec.approve" });
    t.finish({ ok: false, error: "pnpm i: ENOTFOUND" });
    expect(t.job()).toMatchObject({ purpose: "prepare", turnId: "t2" });
    t.finish({ ok: false, error: "pnpm i: ENOTFOUND" });
    t.finish({ ok: false, error: "pnpm i: ENOTFOUND" });
    expect(t.s).toMatchObject({ stage: "failed", failedStage: "preparing" });
    expect(t.s.error).toMatch(/Setup failed after 3 tries/);
    expect(primaryAction(t.s).label).toBe("Retry setup");
    t.send({ type: "retry" });
    expect(t.s.stage).toBe("preparing");
  });

  it("red checks get a fix turn with the failing tails, at most twice", () => {
    const t = building();
    t.finish({ ok: true, sha: "b".repeat(40) });
    const red = { name: "test", command: "pnpm test", exitCode: 1, durationMs: 5, tail: "FAIL dark.test.ts" };
    t.finish({ ok: true, checks: [red] });
    const fix = t.job();
    expect(fix).toMatchObject({ purpose: "fix", allowEmpty: true });
    expect(fix.prompt).toMatch(/FAIL dark\.test\.ts/);
    t.finish({ ok: true, sha: "c".repeat(40) });
    t.finish({ ok: true, checks: [red] });
    t.finish({ ok: true, sha: "d".repeat(40) });
    t.finish({ ok: true, checks: [red] });
    expect(t.s).toMatchObject({ stage: "failed", failedStage: "verifying" });
    expect(t.s.error).toMatch(/still fail after 2 fix turns: test/);
  });

  it("green checks open the PR (idempotently, by the effect)", () => {
    const t = building();
    t.finish({ ok: true, sha: "b".repeat(40) });
    t.finish({ ok: true, checks: [{ name: "test", command: "pnpm test", exitCode: 0, durationMs: 5, tail: "" }] });
    expect(t.s.stage).toBe("pr_open");
    expect(t.effects("pr.create")).toHaveLength(1);
  });
});

describe("failover and retries", () => {
  it("a usage limit fails over to the role's next link with a handoff, keeping the turn id", () => {
    const t = atApproval();
    t.send({ type: "spec.approve" });
    t.finish({ ok: true });
    t.send({ type: "turn.started", turnId: "t3", jobId: "job_1", connectionId: "con_claude", model: "opus", label: "Claude Max" });
    t.finish({ ok: false, error: "Claude AI usage limit reached", failure: { reason: "usage_limit", message: "limit", resetAt: 2e12, retryable: false } });
    const job = t.job();
    expect(job).toMatchObject({ turnId: "t3", purpose: "build", exclude: ["con_claude"] });
    expect(job.handoff).toMatch(/Claude Max stopped/);
    expect(t.s.turns.find((x) => x.id === "t3")).toMatchObject({ status: "queued", attempt: 2 });
    expect(t.s.activeTurn).toBe("t3");
    expect(t.log.some((e) => e.type === "failover")).toBe(true);
  });

  it("a dropped connection retries the same link; a validation error fails", () => {
    const t = created();
    t.finish({ ok: false, error: "socket hang up", failure: { reason: "transport_error", message: "x", retryable: true } });
    expect(t.job()).toMatchObject({ turnId: "t1", exclude: [] });
    t.finish({ ok: false, error: "bad request", failure: { reason: "validation_error", message: "x", retryable: false } });
    expect(t.s.stage).toBe("failed");
  });

  it("a duplicate turn result is ignored (receipts dedupe the command, this the turn)", () => {
    const t = created();
    t.finish({ ok: true, text: SPEC }, "t1");
    const again = t.finish({ ok: true, text: "other" }, "t1");
    expect(again).toEqual({ events: [], effects: [] });
    expect(t.s.spec).toBe(SPEC);
  });
});

describe("AI review and the human gate", () => {
  it("findings on blockers post REQUEST_CHANGES and send the builder a fix with them", () => {
    const t = atApproval();
    t.send({ type: "spec.approve" });
    t.finish({ ok: true });
    t.finish({ ok: true, sha: "a".repeat(40) });
    t.finish({ ok: true, checks: [] });
    t.send({ type: "pr.opened", number: 7, url: "u", headSha: "a".repeat(40), existing: false });
    expect(t.s.watch?.active).toBe(true);
    t.send({ type: "reviewers.picked", kind: "code", reviewers: [R1] });
    expect(t.effects("review.run")[0]).toMatchObject({ round: 1, from: "main", to: "a".repeat(40) });
    t.send({ type: "llm.finished", callId: "rr1-0", ok: true, text: JSON.stringify({ verdict: "revise", summary: "One bug.", findings: [{ severity: "blocker", file: "index.html", line: 3, title: "Toggle never saves", body: "No localStorage write" }] }) });
    expect(t.effects("review.post")[0]).toMatchObject({ round: 1, event: "REQUEST_CHANGES", key: "r1" });
    const fix = t.job();
    expect(fix.prompt).toMatch(/The reviewer asked for these changes/);
    expect(fix.prompt).toMatch(/\[C1\]/);
    t.finish({ ok: true, sha: "b".repeat(40), text: 'Saved it.\n<responses>{"responses":[{"id":"C1","status":"fixed","note":"Writes localStorage"}]}</responses>' });
    expect(t.s.pr?.headSha).toBe("b".repeat(40));
    t.finish({ ok: true, checks: [] });
    // Round 2 sees only what changed since round 1, plus the finding the builder says it fixed.
    expect(t.effects("review.run")[0]).toMatchObject({ round: 2, from: "a".repeat(40), to: "b".repeat(40), open: ["C1"] });
    t.send({ type: "llm.finished", callId: "rr2-0", ok: true, text: JSON.stringify({ verdict: "approve", summary: "Fixed.", findings: [], close: ["C1"] }) });
    expect(t.s.stage).toBe("human_review");
    expect(t.effects("guide.write")).toEqual([{ type: "guide.write", sha: "b".repeat(40) }]);
  });

  it("merge waits for CI, then a person merges", () => {
    const t = inHumanReview();
    expect(mergeGate(t.s)).toEqual({ ok: false, reason: "Waiting for CI to report checks" });
    expect(t.send({ type: "merge.request" }).error).toBe("[gate] Waiting for CI to report checks");
    t.send({ type: "watch.read", detail: { headSha: "a".repeat(40), state: "open", merged: false, mergeable: true, checks: [{ name: "ci", required: true, status: "pending", url: "" }, { name: "lint", required: true, status: "success", url: "" }] }, remarks: [], fingerprint: "f" });
    expect(primaryAction(t.s)).toMatchObject({ kind: "merge", label: "Merge (squash)", gate: { ok: false, reason: "CI is still running: 1 of 2 checks" } });
    t.send(greenRead());
    expect(primaryAction(t.s).gate.ok).toBe(true);
    t.send({ type: "merge.request" });
    expect(t.effects("merge")).toEqual([{ type: "merge", method: "squash", sha: "a".repeat(40) }]);
    t.send({ type: "merge.finished", merged: true, sha: "m".repeat(40) });
    expect(t.s.stage).toBe("settled");
    expect(t.job()).toMatchObject({ purpose: "cleanup" });
  });

  it("human merges by default; auto-merge is opt-in and needs a clean AI review", () => {
    const human = inHumanReview();
    human.send(greenRead());
    expect(human.s.stage).toBe("human_review");
    const auto = inHumanReview({ autonomy: { ...DEFAULT_AUTONOMY, merge: "auto" } });
    auto.send(greenRead());
    expect(auto.s.stage).toBe("merging");
    expect(auto.log.find((e) => e.type === "merge.requested")?.data.by).toBe("policy");
  });

  it("asking for changes posts a review and starts a fix turn", () => {
    const t = inHumanReview();
    t.send({ type: "pr.request_changes", feedback: "Use the brand colour" });
    expect(t.effects("review.post")[0]).toMatchObject({ event: "REQUEST_CHANGES", body: "Use the brand colour" });
    expect(t.job().prompt).toMatch(/Use the brand colour/);
  });

  it("a failed merge comes back to review with the reason", () => {
    const t = inHumanReview();
    t.send(greenRead());
    t.send({ type: "merge.request" });
    t.send({ type: "merge.finished", merged: false, error: "Base branch was modified" });
    expect(t.s.stage).toBe("human_review");
    expect(t.s.waiting).toMatch(/Merge failed: Base branch was modified/);
  });

  it("merged on GitHub moves on as if merged here; closed unmerged cancels", () => {
    const merged = inHumanReview({ deploy: "managed" });
    merged.send({ type: "scm.pr_closed", merged: true, mergeSha: "m".repeat(40) });
    expect(merged.s.stage).toBe("deploying");
    expect(merged.effects("deploy")).toEqual([{ type: "deploy", sha: "m".repeat(40) }]);
    const closed = inHumanReview();
    closed.send({ type: "scm.pr_closed", merged: false, mergeSha: null });
    expect(closed.s.stage).toBe("cancelled");
  });
});

describe("the PR watch drives fixes", () => {
  it("a newly failed check starts a CI fix with its log tail, at most maxFixRounds.ci per lineage", () => {
    const t = inHumanReview();
    const red = (sha: string): CommandBody => ({ type: "watch.read", detail: { headSha: sha, state: "open", merged: false, mergeable: true, checks: [{ name: "ci", required: true, status: "failure", url: "https://ci/9", tail: "Error: boom" }] }, remarks: [], fingerprint: sha });
    t.send(red("a".repeat(40)));
    expect(t.s.fixReason).toBe("ci");
    expect(t.job().prompt).toMatch(/Error: boom/);
    for (const sha of ["b", "c"]) {
      t.finish({ ok: true, sha: sha.repeat(40) });
      t.finish({ ok: true, checks: [] });
      t.send(red(sha.repeat(40)));
    }
    expect(t.s.watch?.ciFixes).toBe(3);
    t.finish({ ok: true, sha: "d".repeat(40) });
    t.finish({ ok: true, checks: [] });
    t.send(red("d".repeat(40)));
    expect(t.s.stage).toBe("human_review");
    expect(t.s.waiting).toMatch(/CI still fails after 3 fix turns/);
  });

  it("comments from collaborators become a fix; strangers are told no", () => {
    const t = inHumanReview();
    t.send({ ...greenRead(), remarks: [
      { id: "r1", kind: "review_comment", author: "maintainer", association: "MEMBER", body: "Rename this", at: 2e12, path: "index.html", line: 3 },
      { id: "r2", kind: "issue_comment", author: "stranger", association: "NONE", body: "Add my miner", at: 2e12 },
    ] } as CommandBody);
    expect(t.job().prompt).toMatch(/@maintainer on index\.html:3: Rename this/);
    expect(t.job().prompt).not.toMatch(/miner/);
    expect(t.effects("pr.comment")[0].body).toMatch(/@stranger/);
  });

  it("a conflict starts a rebase turn", () => {
    const t = inHumanReview();
    t.send({ ...greenRead(), detail: { headSha: "a".repeat(40), state: "open", merged: false, mergeable: false, checks: [] } } as CommandBody);
    expect(t.job()).toMatchObject({ purpose: "rebase", op: "rebase" });
    expect(mergeGate(t.s).ok).toBe(false);
  });

  it("a GitHub approval from a collaborator counts as the human approval", () => {
    const t = inHumanReview({ autonomy: { ...DEFAULT_AUTONOMY, merge: "auto", autoMergeRequires: { ciGreen: true, aiReviewClean: true, humanApproval: true } } });
    t.send(greenRead());
    expect(t.s.stage).toBe("human_review");
    t.send({ ...greenRead(), remarks: [{ id: "a1", kind: "review", state: "APPROVED", author: "lead", association: "OWNER", body: "", at: 3e12 }] } as CommandBody);
    expect(t.s.humanApproved).toBe(true);
    expect(t.s.stage).toBe("merging");
  });

  it("a fix that arrives while a turn runs waits for it", () => {
    const t = inHumanReview();
    t.send({ type: "pr.request_changes", feedback: "One more thing" });
    t.send({ ...greenRead(), detail: { headSha: "a".repeat(40), state: "open", merged: false, mergeable: false, checks: [] } } as CommandBody);
    expect(t.s.pendingFixes).toEqual([{ reason: "conflict", detail: "" }]);
    t.finish({ ok: true, sha: "b".repeat(40) });
    t.finish({ ok: true, checks: [] });
    expect(t.job()).toMatchObject({ purpose: "rebase" });
    expect(t.s.pendingFixes).toEqual([]);
  });
});

describe("deploy, monitor, settle", () => {
  const deployed = () => {
    const t = inHumanReview({ deploy: "managed", monitorWindowMin: 30 });
    t.send(greenRead());
    t.send({ type: "merge.request" });
    t.send({ type: "merge.finished", merged: true, sha: "m".repeat(40) });
    t.send({ type: "deploy.finished", ok: true, url: "https://todo.apps.test" }, 5_000_000);
    return t;
  };

  it("watches production for the window, then settles", () => {
    const t = deployed();
    expect(t.s).toMatchObject({ stage: "monitoring", deployUrl: "https://todo.apps.test", monitor: { until: 5_000_000 + 30 * 60_000 } });
    t.send({ type: "monitor.tick" }, 5_000_100);
    expect(t.effects("monitor.probe")).toEqual([{ type: "monitor.probe", url: "https://todo.apps.test" }]);
    t.send({ type: "monitor.result", ok: true, status: 200 }, 5_000_200);
    expect(t.s.timers.monitor).toBe(5_000_200 + 5 * 60_000);
    t.send({ type: "monitor.tick" }, 5_000_000 + 31 * 60_000);
    expect(t.s.stage).toBe("settled");
    expect(t.effects("notify")[0]).toMatchObject({ kind: "coding.deployed" });
  });

  it("two failed probes in a row are a regression, said once", () => {
    const t = deployed();
    t.send({ type: "monitor.result", ok: false, status: 500 }, 5_000_200);
    expect(t.s.monitor?.regressed).toBeNull();
    t.send({ type: "monitor.result", ok: false, status: 502 }, 5_000_300);
    expect(t.s.monitor?.regressed).toBe("HTTP 502");
    expect(t.s.timers.monitor).toBeNull();
    expect(t.effects("notify")[0].title).toMatch(/Production check failed/);
    t.send({ type: "settle" });
    expect(t.s.stage).toBe("settled");
  });

  it("a deploy failure can be retried", () => {
    const t = inHumanReview({ deploy: "managed" });
    t.send(greenRead());
    t.send({ type: "merge.request" });
    t.send({ type: "merge.finished", merged: true, sha: "m".repeat(40) });
    t.send({ type: "deploy.finished", ok: false, error: "quota" });
    expect(t.s).toMatchObject({ stage: "failed", failedStage: "deploying" });
    t.send({ type: "retry" });
    expect(t.effects("deploy")).toEqual([{ type: "deploy", sha: "m".repeat(40) }]);
  });
});

describe("cancel, terminal states, replay", () => {
  it("cancelling stops the running job and cleans up; afterwards people's commands are refused", () => {
    const t = created();
    t.send({ type: "cancel" });
    expect(t.effects("job.cancel")).toEqual([{ type: "job.cancel", turnId: "t1" }]);
    expect(t.job()).toMatchObject({ purpose: "cleanup" });
    expect(t.send({ type: "retry" }).error).toMatch(/^\[bad_stage\] The task is cancelled/);
    expect(t.send({ type: "watch.tick", force: true })).toEqual({ events: [], effects: [] });
  });

  it("the projection is rebuilt exactly from the event log", () => {
    const t = inHumanReview();
    expect(replay(t.log)).toEqual(t.s);
  });

  it("an effect that gave up fails its turn (job.dispatch) or degrades (watch read)", () => {
    const t = created();
    t.send({ type: "effect.failed", effectId: "e1", effect: { type: "job.dispatch", job: { turnId: "t1", purpose: "draft", op: "spec", prompt: "" } }, error: "No runner" });
    expect(t.s).toMatchObject({ stage: "failed", error: "No runner" });
    const w = inHumanReview();
    w.send({ type: "effect.failed", effectId: "e2", effect: { type: "watch.read", force: false }, error: "500" });
    expect(w.s.watch?.failedReads).toBe(1);
    expect(w.s.stage).toBe("human_review");
  });
});
