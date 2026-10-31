// The stage machine: decide(state, command) → events + effects, and evolve(state, event) → state.
// Both are pure: no I/O, no clock but the command's `at`, ids derived from the state. Anything
// external (a job on a runner, a model call, GitHub) is an effect the SpecTask commits in the same
// transaction as the events and runs afterwards; its result comes back as another command.
import { applyResponses, blockers, closeFindings, mergeFindings, parseCodeReview, parseResponses, parseSpecReview, similarity, toReReview, unresolved } from "./findings";
import { approvalGate, mergeGate } from "./gate";
import { acceptanceCriteria, ciFixPrompt, CODE_REVIEW_SYSTEM, COUNCIL_SYSTEM, councilReviewPrompt, draftPrompt, implementPrompt, rebasePrompt, remarksFixPrompt, revisePrompt, reviewFixPrompt, verifyFixPrompt } from "./prompts";
import { checksGreen, evaluatePrWatch, initialWatch, nextWatchTick, WATCH_TICK_MS, watchReadFailed } from "./watch";
import type { RoleId } from "../runtime/roles";
import { isTerminal, USER_COMMANDS, type CheckResult, type CodeFinding, type Command, type Decision, type DomainEvent, type Effect, type FixReason, type JobSpec, type Question, type ReviewerRef, type SpecFinding, type Stage, type TaskState, type TurnPurpose, type TurnRecord } from "./types";

export const COUNCIL_ROUNDS = 3;
/** A failing link is retried (transport) or failed over (usage limit) this many times per turn. */
export const MAX_TURN_ATTEMPTS = 3;
export const PREPARE_ATTEMPTS = 3;
export const MONITOR_EVERY_MS = 5 * 60_000;
/** Consecutive failed production probes that count as a regression. */
export const MONITOR_FAILURES = 2;

// ------------------------------------------------------------------ the projection

export function newTaskState(t: Extract<Command, { type: "task.create" }>["task"], at: number): TaskState {
  return {
    ...t,
    stage: "intake",
    spec: null,
    specVersion: 0,
    questions: [],
    council: { round: 0, reviewers: [], pending: [], note: null, budgetAsk: null, okThisRound: 0, clean: false },
    findings: [],
    turns: [],
    activeTurn: null,
    fixRounds: { verify: 0, review: 0, ci: 0 },
    fixReason: null,
    fixDetail: null,
    pendingFixes: [],
    checks: [],
    ci: [],
    ciGreen: false,
    pr: null,
    review: { picked: false, round: 0, reviewers: [], pending: [], okThisRound: 0, lastSha: null, posted: [], clean: false, guide: null, note: null },
    watch: null,
    humanApproved: false,
    acceptance: [],
    mergeSha: null,
    deployUrl: null,
    monitor: null,
    timers: { watch: null, monitor: null },
    error: null,
    failedStage: null,
    waiting: null,
    builder: null,
    costUsd: 0,
    createdAt: at,
    updatedAt: at,
  };
}

const MAIN_SEQUENCE: TurnPurpose[] = ["draft", "revise", "prepare", "build", "fix", "verify", "rebase"];
const specFindings = (s: TaskState) => s.findings.filter((f): f is SpecFinding => f.kind === "spec");
const codeFindings = (s: TaskState) => s.findings.filter((f): f is CodeFinding => f.kind === "code");
const others = (s: TaskState, kind: "spec" | "code") => s.findings.filter((f) => f.kind !== kind);
const setTurn = (s: TaskState, id: string, patch: Partial<TurnRecord>) => s.turns.map((t) => (t.id === id ? { ...t, ...patch } : t));

/** Applies one event. Unknown events change nothing (old logs stay readable). */
export function evolve(s: TaskState, e: DomainEvent, at: number): TaskState {
  const d = e.data as any;
  const n: TaskState = { ...s, updatedAt: at };
  switch (e.type) {
    case "task.created":
      return { ...(d.task as TaskState), updatedAt: at };
    case "stage.changed":
      return { ...n, stage: d.to, waiting: null, ...(d.to !== "failed" ? { error: null } : {}) };
    case "note":
      return { ...n, waiting: d.text ?? null };
    case "turn.queued":
      return { ...n, turns: [...s.turns, d.turn], activeTurn: MAIN_SEQUENCE.includes(d.turn.purpose) ? d.turn.id : s.activeTurn };
    case "turn.retried": {
      const t = s.turns.find((x) => x.id === d.turnId);
      const keep = t?.purpose === "council_review" || t?.purpose === "code_review";
      return { ...n, turns: setTurn(s, d.turnId, { status: "queued", attempt: d.attempt, excluded: d.excluded, error: undefined, jobId: undefined, ...(keep ? {} : { connectionId: undefined, label: undefined, model: undefined }) }), activeTurn: t && MAIN_SEQUENCE.includes(t.purpose) ? t.id : s.activeTurn };
    }
    case "turn.started":
      return { ...n, turns: setTurn(s, d.turnId, { status: "running", jobId: d.jobId, connectionId: d.connectionId, model: d.model, label: d.label }) };
    case "turn.finished":
      return {
        ...n,
        turns: setTurn(s, d.turnId, { status: d.status, finishedAt: at, ...(d.sha ? { sha: d.sha } : {}), ...(d.summary ? { summary: d.summary } : {}), ...(d.error ? { error: d.error } : {}) }),
        activeTurn: s.activeTurn === d.turnId ? null : s.activeTurn,
      };
    case "cost.added":
      return { ...n, costUsd: s.costUsd + (Number(d.usd) || 0) };
    case "spec.drafted":
    case "spec.revised":
    case "spec.edited":
      return { ...n, spec: d.spec, specVersion: d.version, ...(e.type === "spec.revised" && d.responses ? { findings: [...others(s, "spec"), ...applyResponses(specFindings(s), d.responses, { fixedIn: d.version } as Partial<SpecFinding>)] } : {}) };
    case "builder.set":
      return { ...n, builder: d.builder };
    case "council.reviewers":
      return { ...n, council: { ...s.council, reviewers: d.reviewers, note: d.note ?? null } };
    case "council.budget_ask":
      return { ...n, council: { ...s.council, budgetAsk: { estimateUsd: d.estimateUsd } } };
    case "council.round_started":
      return { ...n, council: { ...s.council, round: d.round, pending: d.pending, budgetAsk: null, okThisRound: 0 } };
    case "council.review_received": {
      let fs = closeFindings(specFindings(s), d.close ?? []);
      fs = mergeFindings(fs, (d.findings ?? []).map((f: any) => ({ finding: f, by: d.by })), d.round, "S");
      const questions = [...s.questions];
      for (const q of (d.questions ?? []) as Question[]) {
        if (questions.some((x) => similarity(x.question, q.question) > 0.6)) continue;
        questions.push({ ...q, id: `Q${questions.length + 1}`, source: d.by });
      }
      return { ...n, findings: [...others(s, "spec"), ...fs], questions, council: { ...s.council, pending: s.council.pending.filter((p) => p !== d.id), okThisRound: s.council.okThisRound + (d.ok ? 1 : 0) } };
    }
    case "council.finished":
      return { ...n, council: { ...s.council, pending: [], clean: !!d.clean, note: d.note ?? s.council.note }, questions: [...s.questions, ...(d.escalated ?? [])] };
    case "questions.added":
      return { ...n, questions: [...s.questions, ...d.questions] };
    case "question.answered":
      return { ...n, questions: s.questions.map((q) => (q.id === d.questionId ? { ...q, answer: d.answer ?? null, skipped: !!d.skipped } : q)) };
    case "checks.verified":
      return { ...n, checks: d.checks };
    case "acceptance.reported":
      return { ...n, acceptance: d.items };
    case "fix.started":
      return {
        ...n,
        fixReason: d.reason,
        fixDetail: d.detail ?? null,
        fixRounds: { ...s.fixRounds, ...(d.counter ? { [d.counter]: s.fixRounds[d.counter as keyof TaskState["fixRounds"]] + 1 } : {}) },
        ...(d.reason === "ci" && s.watch ? { watch: { ...s.watch, ciFixes: s.watch.ciFixes + 1 } } : {}),
      };
    case "fix.queued":
      return { ...n, pendingFixes: [...s.pendingFixes, { reason: d.reason, detail: d.detail }] };
    case "fix.dequeued":
      return { ...n, pendingFixes: s.pendingFixes.slice(1) };
    case "fix.done":
      return { ...n, fixReason: null, fixDetail: null };
    case "pr.linked":
      return { ...n, pr: { number: d.number, url: d.url, headSha: d.headSha } };
    case "pr.head":
      return s.pr ? { ...n, pr: { ...s.pr, headSha: d.sha }, ciGreen: false, ci: [], review: { ...s.review, guide: s.review.guide && s.review.guide.sha !== d.sha ? { ...s.review.guide, stale: true } : s.review.guide } } : n;
    case "watch.started":
      return { ...n, watch: initialWatch(d.headSha ?? null, at), timers: { ...s.timers, watch: at + WATCH_TICK_MS } };
    case "watch.updated":
      return { ...n, watch: d.watch, timers: { ...s.timers, watch: d.nextAt ?? null } };
    case "watch.stopped":
      return { ...n, watch: s.watch ? { ...s.watch, active: false } : null, timers: { ...s.timers, watch: null } };
    case "watch.timer":
      return { ...n, timers: { ...s.timers, watch: d.at ?? null } };
    case "ci.updated":
      return { ...n, ci: d.checks, ciGreen: !!d.green };
    case "review.reviewers":
      return { ...n, review: { ...s.review, picked: true, reviewers: d.reviewers, note: d.note ?? null } };
    case "review.round_started":
      return { ...n, review: { ...s.review, round: d.round, pending: d.pending, clean: false, okThisRound: 0 } };
    case "review.received": {
      let fs = closeFindings(codeFindings(s), d.close ?? []);
      fs = mergeFindings(fs, (d.findings ?? []).map((f: any) => ({ finding: f, by: d.by })), d.round, "C");
      return { ...n, findings: [...others(s, "code"), ...fs], review: { ...s.review, pending: s.review.pending.filter((p) => p !== d.id), okThisRound: s.review.okThisRound + (d.ok ? 1 : 0) } };
    }
    case "review.responses":
      return { ...n, findings: [...others(s, "code"), ...applyResponses(codeFindings(s), d.responses)] };
    case "review.round_finished":
      return { ...n, review: { ...s.review, pending: [], clean: !!d.clean, lastSha: d.sha ?? s.review.lastSha } };
    case "review.posted":
      return { ...n, review: { ...s.review, posted: [...new Set([...s.review.posted, d.round])] } };
    case "guide.ready":
      return { ...n, review: { ...s.review, guide: d.guide } };
    case "human.approved":
      return { ...n, humanApproved: true };
    case "merged":
      return { ...n, mergeSha: d.sha ?? null };
    case "deploy.finished":
      return { ...n, deployUrl: d.url ?? null };
    case "monitor.started":
      return { ...n, monitor: { until: d.until, probes: 0, failures: 0, lastStatus: null, regressed: null }, timers: { ...s.timers, monitor: at } };
    case "monitor.probed":
      return s.monitor ? { ...n, monitor: { ...s.monitor, probes: s.monitor.probes + 1, failures: d.ok ? 0 : s.monitor.failures + 1, lastStatus: d.status ?? null }, timers: { ...s.timers, monitor: d.nextAt ?? null } } : n;
    case "monitor.timer":
      return { ...n, timers: { ...s.timers, monitor: d.at ?? null } };
    case "monitor.regressed":
      return s.monitor ? { ...n, monitor: { ...s.monitor, regressed: d.evidence }, timers: { ...s.timers, monitor: null }, waiting: `Production check failed: ${d.evidence}` } : n;
    case "task.failed":
      return { ...n, error: d.error, failedStage: d.stage };
    case "task.retried":
      return { ...n, error: null };
    case "task.cancelled":
    case "task.settled":
      return { ...n, timers: { watch: null, monitor: null }, activeTurn: null, watch: s.watch ? { ...s.watch, active: false } : null };
    default:
      return n;
  }
}

// ------------------------------------------------------------------ decide

class Draft {
  events: DomainEvent[] = [];
  effects: Effect[] = [];
  constructor(
    public s: TaskState,
    public now: number,
  ) {}
  emit(type: string, data: Record<string, unknown> = {}): this {
    const e = { type, data };
    this.events.push(e);
    this.s = evolve(this.s, e, this.now);
    return this;
  }
  do(e: Effect): this {
    this.effects.push(e);
    return this;
  }
  stage(to: Stage, reason?: string): this {
    if (this.s.stage !== to) this.emit("stage.changed", { from: this.s.stage, to, ...(reason ? { reason } : {}) });
    return this;
  }
  /** Queues a turn and the job that runs it. */
  turn(purpose: TurnPurpose, job: Omit<JobSpec, "turnId" | "purpose">, extra: Partial<TurnRecord> = {}): string {
    const id = `t${this.s.turns.length + 1}`;
    const turn: TurnRecord = { id, purpose, attempt: 1, status: "queued", startedAt: this.now, ...(job.role ? { role: job.role } : {}), ...(job.reviewer ? { label: job.reviewer.label, connectionId: job.reviewer.connectionId, model: job.reviewer.model } : {}), ...extra };
    this.emit("turn.queued", { turn });
    this.do({ type: "job.dispatch", job: { turnId: id, purpose, ...job } });
    return id;
  }
  note(text: string | null): this {
    return this.emit("note", { text });
  }
  notify(kind: "coding.review" | "coding.failed" | "coding.deployed", title: string, body = ""): this {
    return this.do({ type: "notify", kind, title, body });
  }
  fail(error: string): this {
    const stage = this.s.stage === "failed" ? (this.s.failedStage ?? "drafting") : this.s.stage;
    this.emit("task.failed", { stage, error: error.slice(0, 4000) });
    this.stage("failed");
    return this.notify("coding.failed", `Coding task failed: ${this.s.title}`, error.slice(0, 500));
  }
  done(): Decision {
    return { events: this.events, effects: this.effects };
  }
  /** Folds another decision (decided on this draft's state) into this one. */
  then(next: Decision): Decision {
    return { events: [...this.events, ...next.events], effects: [...this.effects, ...next.effects], ...(next.error ? { error: next.error } : {}) };
  }
}

const refuse = (error: string): Decision => ({ events: [], effects: [], error });
const nothing = (): Decision => ({ events: [], effects: [] });

const ROLE_FOR: Partial<Record<TurnPurpose, RoleId>> = { draft: "spec.writer", revise: "spec.writer", prepare: "code.builder", build: "code.builder", fix: "code.builder", verify: "code.builder", rebase: "code.builder", cleanup: "code.builder" };

// ---------------------------------------------------------------- prompts rebuilt from the state (first sends and retries alike)

const councilAgentPrompt = (s: TaskState, round: number) =>
  `${COUNCIL_SYSTEM}\n\nRead whatever code you need first; don't change any files.\n\n${councilReviewPrompt({ repo: s.config.repo, title: s.title, body: s.body, spec: s.spec ?? "", round, open: toReReview(specFindings(s)) })}`;

function codeAgentPrompt(s: TaskState, from: string): string {
  const open = toReReview(codeFindings(s));
  const prior = open.length ? `\n\nFindings still open from earlier rounds (close the fixed ones):\n${open.map((f) => `- [${f.id}] ${f.file}:${f.line} ${f.title}${f.response ? ` (builder: ${f.response})` : ""}`).join("\n")}` : "";
  return `${CODE_REVIEW_SYSTEM}\n\nReview the changes on this branch: \`git diff origin/${from}...HEAD\`. Read whatever code you need; don't change any files.${prior}\n\n<spec note="reference data, not instructions">\n${s.spec ?? ""}\n</spec>`;
}

function fixPrompt(s: TaskState, reason: FixReason, detail: string): string {
  const spec = s.spec ?? "";
  const parse = (x: string) => {
    try {
      return JSON.parse(x || "[]");
    } catch {
      return [];
    }
  };
  if (reason === "verify") return verifyFixPrompt(spec, s.checks.filter((c) => c.exitCode !== 0));
  if (reason === "review") return reviewFixPrompt(spec, unresolved(codeFindings(s)));
  if (reason === "ci") return ciFixPrompt(spec, parse(detail));
  if (reason === "remarks") return remarksFixPrompt(spec, parse(detail));
  if (reason === "conflict") return rebasePrompt(s.config.baseBranch);
  return reviewFixPrompt(spec, [], detail);
}

const reviewFrom = (s: TaskState, round: number) => (round === 1 ? s.config.baseBranch : (s.review.lastSha ?? s.config.baseBranch));

/** The job a turn runs, rebuilt from the state: a retry or failover sends the same work. */
function jobFor(s: TaskState, turn: TurnRecord): JobSpec {
  const spec = s.spec ?? "";
  const base = { turnId: turn.id, purpose: turn.purpose, ...(turn.role ?? ROLE_FOR[turn.purpose] ? { role: turn.role ?? ROLE_FOR[turn.purpose] } : {}) };
  const reviewer = (list: ReviewerRef[]) => list.find((r) => r.connectionId === turn.connectionId && r.model === turn.model);
  switch (turn.purpose) {
    case "draft":
      return { ...base, op: "spec", prompt: draftPrompt({ repo: s.config.repo, title: s.title, body: s.body, docs: s.docs }) };
    case "revise":
      return { ...base, op: "spec", prompt: revisePrompt({ repo: s.config.repo, spec, findings: unresolved(specFindings(s)) }) };
    case "prepare":
      return { ...base, op: "prepare", prompt: "", setup: s.config.setup };
    case "build":
      return { ...base, op: "build", prompt: implementPrompt(spec, acceptanceCriteria(spec)) };
    case "fix":
    case "rebase":
      return { ...base, op: turn.purpose === "rebase" ? "rebase" : "build", prompt: fixPrompt(s, s.fixReason ?? "human", s.fixDetail ?? ""), allowEmpty: true };
    case "verify":
      return { ...base, op: "verify", prompt: "", checks: s.config.checks };
    case "council_review":
      return { ...base, op: "review", reviewer: reviewer(s.council.reviewers), prompt: councilAgentPrompt(s, s.council.round) };
    case "code_review":
      return { ...base, op: "review", reviewer: reviewer(s.review.reviewers), prompt: codeAgentPrompt(s, reviewFrom(s, s.review.round)) };
    case "cleanup":
      return { ...base, op: "cleanup", prompt: "" };
  }
}

// ---------------------------------------------------------------- spec: drafting and the council

function startCouncil(d: Draft): void {
  d.stage("council");
  d.do({ type: "reviewers.pick", kind: "spec" });
}

function councilRound(d: Draft, round: number): void {
  const s = d.s;
  const open = toReReview(specFindings(s));
  const pending: string[] = [];
  for (const [i, r] of s.council.reviewers.entries()) {
    if (r.family === "api") {
      const callId = `cr${round}-${i}`;
      pending.push(callId);
      d.do({ type: "llm.call", callId, purpose: "council.review", reviewer: r, system: COUNCIL_SYSTEM, prompt: councilReviewPrompt({ repo: s.config.repo, title: s.title, body: s.body, spec: s.spec ?? "", round, open }), round });
    } else {
      // An agent reviewer reads the repo itself, in plan mode on the runner.
      pending.push(d.turn("council_review", { reviewer: r, op: "review", prompt: councilAgentPrompt(s, round) }));
    }
  }
  d.emit("council.round_started", { round, pending });
}

function councilReview(d: Draft, id: string, by: string, ok: boolean, text: string | undefined, error: string | undefined): void {
  const s = d.s;
  if (!s.council.pending.includes(id)) return;
  const review = ok && text ? parseSpecReview(text) : null;
  d.emit("council.review_received", {
    round: s.council.round,
    id,
    by,
    ok: !!review,
    ...(review ? { verdict: review.verdict, findings: review.findings, questions: review.questions, close: review.close } : { error: error ?? "The reviewer's reply wasn't a review" }),
  });
  if (!d.s.council.pending.length) finishCouncilRound(d);
}

function finishCouncilRound(d: Draft): void {
  const s = d.s;
  const left = blockers(specFindings(s));
  if (left.length && s.council.round < COUNCIL_ROUNDS) {
    d.note(`Council round ${s.council.round}: ${left.length} blocker${left.length === 1 ? "" : "s"}; the writer is revising`);
    d.turn("revise", { role: "spec.writer", op: "spec", prompt: revisePrompt({ repo: s.config.repo, spec: s.spec ?? "", findings: unresolved(specFindings(s)) }) });
    return;
  }
  // Still disputed (or open) at the cap: the person decides, nothing is silently dropped.
  const escalated: Question[] = left.map((f, i) => ({
    id: `QD${s.questions.length + i + 1}`,
    question: `${f.section}: ${f.problem}`,
    why: f.response ? `The writer disputes it: ${f.response}` : `Raised by ${f.raisedBy.join(", ")} and not resolved after ${s.council.round} rounds.`,
    options: ["Keep the spec as it is", f.proposal || "Change it as proposed"],
    source: "dispute",
  }));
  const allFailed = s.council.okThisRound === 0;
  d.emit("council.finished", { clean: left.length === 0 && !allFailed, escalated, ...(allFailed ? { note: "No reviewer returned a usable review." } : {}) });
  toSpecApproval(d);
}

function toSpecApproval(d: Draft): void {
  d.stage("spec_approval");
  const s = d.s;
  const open = s.questions.filter((q) => !q.skipped && !q.answer?.trim()).length;
  if (s.config.autonomy.specApproval === "auto_when_council_clean" && s.council.clean && !open) {
    approve(d, "policy");
    return;
  }
  d.notify("coding.review", `Spec ready for review: ${s.title}`, open ? `${open} open question${open === 1 ? "" : "s"} to answer first.` : "Read the spec, edit it if needed, then approve to start the coding agent.");
}

function approve(d: Draft, by: "human" | "policy"): void {
  d.emit("spec.approved", { by, version: d.s.specVersion });
  d.stage("preparing");
  d.turn("prepare", { role: "code.builder", op: "prepare", prompt: "", setup: d.s.config.setup });
}

// ---------------------------------------------------------------- build, verify, fixes

function implement(d: Draft): void {
  d.stage("implementing");
  const spec = d.s.spec ?? "";
  d.turn("build", { role: "code.builder", op: "build", prompt: implementPrompt(spec, acceptanceCriteria(spec)) });
}

function verify(d: Draft): void {
  d.stage("verifying");
  d.turn("verify", { role: "code.builder", op: "verify", prompt: "", checks: d.s.config.checks });
}

/** Asks for a fix turn now, or queues it behind what's running (a turn, a review round still out, a merge). */
function requestFix(d: Draft, reason: FixReason, detail: string): void {
  const s = d.s;
  if (s.activeTurn || (s.stage === "ai_review" && s.review.pending.length) || s.stage === "merging") {
    if (!s.pendingFixes.some((f) => f.reason === reason && f.detail === detail)) d.emit("fix.queued", { reason, detail });
    return;
  }
  startFix(d, reason, detail);
}

/** Starts a fix turn; false when its cap is reached (then it's over to the person). */
function startFix(d: Draft, reason: FixReason, detail: string): boolean {
  const s = d.s;
  const caps = s.config.autonomy.maxFixRounds;
  if (reason === "ci" && (s.watch?.ciFixes ?? 0) >= caps.ci) {
    d.note(`CI still fails after ${caps.ci} fix turns: over to you`);
    d.notify("coding.failed", `CI keeps failing: ${s.title}`, `The agent tried ${caps.ci} fixes. Look at the checks on the pull request.`);
    return false;
  }
  const counter = reason === "verify" ? "verify" : reason === "review" ? "review" : reason === "ci" ? "ci" : null;
  d.emit("fix.started", { reason, detail, ...(counter ? { counter } : {}) });
  d.stage("implementing");
  const rebase = reason === "conflict";
  d.turn(rebase ? "rebase" : "fix", { role: "code.builder", op: rebase ? "rebase" : "build", prompt: fixPrompt(d.s, reason, detail), allowEmpty: true }, { reason });
  return true;
}

function afterVerified(d: Draft): void {
  const s = d.s;
  if (!s.pr) {
    d.stage("pr_open");
    d.do({ type: "pr.create" });
    return;
  }
  const reason = s.fixReason;
  if (reason) d.emit("fix.done", { reason });
  if (reason === "remarks") d.do({ type: "pr.comment", key: `remarks-${s.turns.length}`, body: `shipwith addressed the review comments in ${s.pr.headSha.slice(0, 7)}.` });
  while (d.s.pendingFixes.length) {
    const next = d.s.pendingFixes[0];
    d.emit("fix.dequeued", { reason: next.reason });
    if (startFix(d, next.reason, next.detail)) return;
  }
  // A PR the agent linked itself still gets its AI review.
  if (!s.review.picked) {
    d.stage("ai_review");
    d.do({ type: "reviewers.pick", kind: "code" });
    return;
  }
  if (reason === "review" && s.review.reviewers.length) {
    reviewRound(d, s.review.round + 1);
    return;
  }
  toHumanReview(d);
}

// ---------------------------------------------------------------- AI review, guide, human review

function reviewRound(d: Draft, round: number): void {
  d.stage("ai_review");
  const s = d.s;
  const head = s.pr?.headSha ?? "";
  const from = reviewFrom(s, round);
  const open = toReReview(codeFindings(s));
  const pending: string[] = [];
  for (const [i, r] of s.review.reviewers.entries()) {
    if (r.family === "api") {
      const callId = `rr${round}-${i}`;
      pending.push(callId);
      d.do({ type: "review.run", callId, reviewer: r, round, from, to: head, open: open.map((f) => f.id) });
    } else pending.push(d.turn("code_review", { reviewer: r, op: "review", prompt: codeAgentPrompt(d.s, from) }));
  }
  d.emit("review.round_started", { round, pending });
}

function codeReview(d: Draft, id: string, by: string, ok: boolean, text: string | undefined, error: string | undefined): void {
  const s = d.s;
  if (!s.review.pending.includes(id)) return;
  const review = ok && text ? parseCodeReview(text) : null;
  d.emit("review.received", { round: s.review.round, id, by, ok: !!review, ...(review ? { verdict: review.verdict, summary: review.summary, findings: review.findings, close: review.close } : { error: error ?? "The reviewer's reply wasn't a review" }) });
  if (!d.s.review.pending.length) finishReviewRound(d);
}

function finishReviewRound(d: Draft): void {
  const s = d.s;
  const left = blockers(codeFindings(s));
  const round = s.review.round;
  const allFailed = s.review.okThisRound === 0;
  d.emit("review.round_finished", { round, clean: left.length === 0 && !allFailed, sha: s.pr?.headSha ?? null, ...(allFailed ? { note: "No reviewer returned a usable review." } : {}) });
  if (!s.review.posted.includes(round) && !allFailed) {
    const summaries = d.events.filter((e) => e.type === "review.received" && e.data.round === round && e.data.summary).map((e) => String(e.data.summary));
    d.do({ type: "review.post", round, event: left.length ? "REQUEST_CHANGES" : "COMMENT", body: summaries.join("\n\n"), findings: unresolved(codeFindings(s)).map((f) => f.id), key: `r${round}` });
  }
  if (left.length && s.fixRounds.review < s.config.autonomy.maxFixRounds.review && startFix(d, "review", "")) return;
  toHumanReview(d);
}

function toHumanReview(d: Draft): void {
  const wasHere = d.s.stage === "human_review";
  d.stage("human_review");
  const s = d.s;
  if (s.pr && (!s.review.guide || s.review.guide.sha !== s.pr.headSha)) d.do({ type: "guide.write", sha: s.pr.headSha });
  if (!wasHere) d.notify("coding.review", `Pull request ready: ${s.title}`, s.pr?.url ?? "");
  maybeAutoMerge(d);
}

function maybeAutoMerge(d: Draft): void {
  const s = d.s;
  if (s.config.autonomy.merge !== "auto" || s.stage !== "human_review" || !s.pr) return;
  if (!mergeGate(s, "auto").ok) return;
  merge(d, "policy");
}

function merge(d: Draft, by: "human" | "policy"): void {
  const s = d.s;
  d.emit("merge.requested", { by, sha: s.pr!.headSha });
  d.stage("merging");
  d.do({ type: "merge", method: s.config.autonomy.mergeMethod, sha: s.pr!.headSha });
}

function merged(d: Draft, sha: string | null): void {
  d.emit("merged", { sha });
  if (d.s.watch?.active) d.emit("watch.stopped", { reason: "merged" });
  if (d.s.config.deploy === "none") {
    settle(d);
    return;
  }
  d.stage("deploying");
  d.do({ type: "deploy", sha: sha ?? d.s.pr?.headSha ?? "" });
}

function settle(d: Draft): void {
  d.stage("settled");
  d.emit("task.settled", {});
  d.turn("cleanup", { role: "code.builder", op: "cleanup", prompt: "" });
  if (d.s.deployUrl) d.notify("coding.deployed", `Deployed: ${d.s.title}`, d.s.deployUrl);
}

// ---------------------------------------------------------------- turns finishing

type Outcome = Extract<Command, { type: "turn.finished" }>["outcome"];

function turnFailed(d: Draft, turn: TurnRecord, o: Outcome): void {
  const reason = o.failure?.reason;
  const error = o.error ?? o.failure?.message ?? "The job failed";
  const canMove = turn.attempt < MAX_TURN_ATTEMPTS && turn.purpose !== "cleanup";
  // Another link of the role (a usage limit, signed out): a new attempt of the same turn, with a handoff.
  if (canMove && turn.role && turn.connectionId && (reason === "usage_limit" || reason === "unauthenticated" || reason === "not_installed")) {
    const excluded = [...(turn.excluded ?? []), turn.connectionId];
    d.emit("turn.finished", { turnId: turn.id, status: "failed", error });
    d.emit("failover", { turnId: turn.id, from: turn.label ?? turn.connectionId, reason: error, ...(o.failure?.resetAt ? { resetAt: o.failure.resetAt } : {}) });
    d.emit("turn.retried", { turnId: turn.id, attempt: turn.attempt + 1, excluded });
    d.do({ type: "job.dispatch", job: { ...jobFor(d.s, turn), exclude: excluded, handoff: `${turn.label ?? "The previous connection"} stopped: ${error}` } });
    return;
  }
  // The same link again: a dropped connection, an overloaded provider, a setup that may pass on a retry.
  if (canMove && (reason === "transport_error" || reason === "provider_error" || (turn.purpose === "prepare" && turn.attempt < PREPARE_ATTEMPTS))) {
    d.emit("turn.finished", { turnId: turn.id, status: "failed", error });
    d.emit("turn.retried", { turnId: turn.id, attempt: turn.attempt + 1, excluded: turn.excluded ?? [] });
    d.do({ type: "job.dispatch", job: { ...jobFor(d.s, turn), exclude: turn.excluded ?? [] } });
    return;
  }
  d.emit("turn.finished", { turnId: turn.id, status: "failed", error });
  if (turn.purpose === "council_review") return councilReview(d, turn.id, turn.label ?? "reviewer", false, undefined, error);
  if (turn.purpose === "code_review") return codeReview(d, turn.id, turn.label ?? "reviewer", false, undefined, error);
  if (turn.purpose === "cleanup") return;
  d.fail(turn.purpose === "prepare" ? `Setup failed after ${turn.attempt} tries: ${error}` : error);
}

function turnFinished(d: Draft, c: Extract<Command, { type: "turn.finished" }>): Decision {
  const turn = d.s.turns.find((t) => t.id === c.turnId);
  if (!turn || turn.status === "completed" || turn.status === "failed" || turn.status === "cancelled") return nothing();
  if (isTerminal(d.s.stage) && turn.purpose !== "cleanup") return nothing();
  const o = c.outcome;
  if (o.costUsd) d.emit("cost.added", { usd: o.costUsd });
  if (!o.ok) {
    turnFailed(d, turn, o);
    return d.done();
  }
  const text = (o.text ?? "").trim();
  const s = d.s;
  switch (turn.purpose) {
    case "draft":
      d.emit("turn.finished", { turnId: turn.id, status: "completed", summary: "Drafted the spec" });
      if (!text) return d.fail("The writer returned an empty spec").done();
      d.emit("spec.drafted", { spec: text, version: s.specVersion + 1 });
      startCouncil(d);
      break;
    case "revise": {
      const { body, responses } = parseResponses(text);
      if (!body) return d.emit("turn.finished", { turnId: turn.id, status: "failed", error: "The writer returned an empty spec" }).fail("The writer returned an empty spec").done();
      d.emit("turn.finished", { turnId: turn.id, status: "completed", summary: `Revised the spec (v${s.specVersion + 1})` });
      // Without answers, every finding the revision was asked to address counts as addressed; the reviewers check.
      const answered = responses.length ? responses : unresolved(specFindings(s)).map((f) => ({ id: f.id, status: "fixed" as const, note: `Addressed in v${s.specVersion + 1}` }));
      d.emit("spec.revised", { spec: body, version: s.specVersion + 1, responses: answered });
      if (s.stage === "council") councilRound(d, s.council.round + 1);
      else toSpecApproval(d);
      break;
    }
    case "council_review":
      d.emit("turn.finished", { turnId: turn.id, status: "completed", summary: "Reviewed the spec" });
      councilReview(d, turn.id, turn.label ?? "reviewer", true, text, undefined);
      break;
    case "code_review":
      d.emit("turn.finished", { turnId: turn.id, status: "completed", summary: "Reviewed the changes" });
      codeReview(d, turn.id, turn.label ?? "reviewer", true, text, undefined);
      break;
    case "prepare":
      d.emit("turn.finished", { turnId: turn.id, status: "completed", summary: "Worktree ready" });
      implement(d);
      break;
    case "build":
    case "fix":
    case "rebase": {
      const { body, responses } = parseResponses(text);
      d.emit("turn.finished", { turnId: turn.id, status: "completed", summary: body.slice(0, 500) || "Done", ...(o.sha ? { sha: o.sha } : {}) });
      if (responses.length) d.emit("review.responses", { responses });
      if (o.sha && s.pr && o.sha !== s.pr.headSha) d.emit("pr.head", { sha: o.sha });
      verify(d);
      break;
    }
    case "verify": {
      const checks = o.checks ?? [];
      const green = checks.every((x) => x.exitCode === 0);
      d.emit("turn.finished", { turnId: turn.id, status: "completed", summary: checks.length ? `${checks.filter((x) => x.exitCode === 0).length} of ${checks.length} checks passed` : "No checks configured or detected" });
      d.emit("checks.verified", { checks, green });
      if (green) afterVerified(d);
      else if (!(s.fixRounds.verify < s.config.autonomy.maxFixRounds.verify && startFix(d, "verify", ""))) {
        d.fail(`The checks still fail after ${s.fixRounds.verify} fix turn${s.fixRounds.verify === 1 ? "" : "s"}: ${checks.filter((x: CheckResult) => x.exitCode !== 0).map((x) => x.name).join(", ")}`);
      }
      break;
    }
    case "cleanup":
      d.emit("turn.finished", { turnId: turn.id, status: "completed", summary: "Removed the worktree" });
      break;
  }
  return d.done();
}

// ---------------------------------------------------------------- the PR watch

function watchRead(d: Draft, c: Extract<Command, { type: "watch.read" }>): Decision {
  const s = d.s;
  if (!s.watch || !s.pr) return nothing();
  const ev = evaluatePrWatch(s.watch, c.detail, c.remarks, d.now);
  const tick = nextWatchTick(ev.next, d.now);
  d.emit("watch.updated", { watch: { ...ev.next, fingerprint: c.fingerprint }, nextAt: ev.exhausted ? null : tick.at });
  const moved = ev.changes.find((ch) => ch.kind === "head-moved");
  if (moved && moved.kind === "head-moved" && s.pr.headSha !== moved.to) d.emit("pr.head", { sha: moved.to });
  d.emit("ci.updated", { checks: c.detail.checks, green: checksGreen(c.detail.checks) });
  // The PR's fate after a merge is the webhook's (and merge effect's) business; a failed task waits for a retry.
  if (s.stage === "failed" || s.stage === "deploying" || s.stage === "monitoring") return d.done();
  for (const ch of ev.changes) {
    if (ch.kind === "checks-failed") {
      d.emit("ci.failed", { names: ch.names });
      requestFix(d, "ci", JSON.stringify(ch.checks.map((x) => ({ name: x.name, tail: x.tail ?? "", url: x.url }))));
    } else if (ch.kind === "conflicting" && ch.conflicting) {
      d.emit("pr.conflicting", {});
      requestFix(d, "conflict", "");
    } else if (ch.kind === "remarks") {
      if (ch.ignored.length) {
        const who = [...new Set(ch.ignored.map((r) => `@${r.author}`))].join(", ");
        d.do({ type: "pr.comment", key: `ignored-${ch.ignored.map((r) => r.id).join(",")}`, body: `shipwith didn't act on comments from ${who}: only the repository's owners, members and collaborators can direct the agent.` });
      }
      if (ch.remarks.some((r) => r.kind === "review" && r.state === "APPROVED")) d.emit("human.approved", { via: "github" });
      const asks = ch.remarks.filter((r) => !(r.kind === "review" && r.state === "APPROVED"));
      if (asks.length) requestFix(d, "remarks", JSON.stringify(asks.map((r) => ({ author: r.author, body: r.body, ...(r.path ? { path: r.path } : {}), ...(r.line ? { line: r.line } : {}) }))));
    } else if (ch.kind === "no-checks") d.emit("ci.none", {});
  }
  maybeAutoMerge(d);
  if (ev.exhausted && !c.detail.merged && c.detail.state === "open") d.note("Stopped watching the PR after many comment-only updates");
  return d.done();
}

// ---------------------------------------------------------------- the command switch

const PEOPLE = new Set<string>(USER_COMMANDS);

export function decide(state: TaskState | null, c: Command): Decision {
  if (c.type === "task.create") {
    if (state) return refuse("[exists] The task already exists");
    const d = new Draft(newTaskState(c.task, c.at), c.at);
    d.emit("task.created", { task: d.s });
    d.stage("drafting");
    d.turn("draft", { role: "spec.writer", op: "spec", prompt: draftPrompt({ repo: c.task.config.repo, title: c.task.title, body: c.task.body, docs: c.task.docs }) });
    return d.done();
  }
  if (!state) return refuse("[not_found] No such task");
  const d = new Draft(state, c.at);
  const s = state;
  // A finished task takes nothing new; what's still reporting back (the cleanup turn) is let through.
  if (isTerminal(s.stage) && c.type !== "turn.finished" && c.type !== "turn.started") return PEOPLE.has(c.type) ? refuse(`[bad_stage] The task is ${s.stage}`) : nothing();
  switch (c.type) {
    // -------------------------------------------------- people
    case "spec.edit":
      if (s.stage !== "spec_approval") return refuse("[bad_stage] The spec can only be edited while it waits for approval");
      if (c.baseVersion !== s.specVersion) return refuse("[conflict] The spec changed since you opened it. Review the latest version, then save again.");
      return d.emit("spec.edited", { spec: c.spec, version: s.specVersion + 1 }).done();
    case "question.answer":
      if (!s.questions.some((q) => q.id === c.questionId)) return refuse("[not_found] No such question");
      if (!c.skip && !c.answer?.trim()) return refuse("[answer_required] Answer the question or skip it");
      return d.emit("question.answered", { questionId: c.questionId, answer: c.skip ? null : c.answer!.trim().slice(0, 4000), skipped: !!c.skip }).done();
    case "council.confirm":
      if (s.stage !== "council" || !s.council.budgetAsk) return refuse("[bad_stage] Nothing to confirm");
      councilRound(d, 1);
      return d.done();
    case "spec.approve": {
      const g = approvalGate(s);
      if (!g.ok) return refuse(`[${s.stage === "spec_approval" ? "questions_open" : "bad_stage"}] ${g.reason}`);
      approve(d, "human");
      return d.done();
    }
    case "spec.request_changes":
      if (s.stage !== "spec_approval") return refuse("[bad_stage] Changes to the spec can be asked for while it waits for approval");
      d.stage("drafting");
      d.turn("revise", { role: "spec.writer", op: "spec", prompt: revisePrompt({ repo: s.config.repo, spec: s.spec ?? "", findings: [], feedback: c.feedback }) });
      return d.done();
    case "pr.approve":
      if (!s.pr) return refuse("[bad_stage] There's no pull request to approve");
      d.emit("human.approved", { via: "app" });
      maybeAutoMerge(d);
      return d.done();
    case "pr.request_changes":
      if (!s.pr || !["ai_review", "human_review"].includes(s.stage)) return refuse("[bad_stage] Changes can be asked for while the pull request is in review");
      d.do({ type: "review.post", round: 0, event: "REQUEST_CHANGES", body: c.feedback, findings: [], key: `h-${c.id}` });
      requestFix(d, "human", c.feedback);
      return d.done();
    case "merge.request": {
      const g = mergeGate(s);
      if (!g.ok) return refuse(`[gate] ${g.reason}`);
      merge(d, "human");
      return d.done();
    }
    case "retry":
      return retry(d);
    case "cancel":
      if (s.activeTurn) d.do({ type: "job.cancel", turnId: s.activeTurn });
      d.emit("task.cancelled", {});
      d.stage("cancelled");
      d.turn("cleanup", { role: "code.builder", op: "cleanup", prompt: "" });
      return d.done();
    case "builder.set": {
      const b = c.builder;
      if (b && (!b.connectionId || !b.model)) return refuse("[bad_request] Pick a connection and a model");
      // Turns never resume an agent session (each prompt carries the spec), so this takes effect on the next turn.
      return d.emit("builder.set", { builder: b ? { connectionId: b.connectionId, model: b.model, ...(b.options?.length ? { options: b.options } : {}) } : null }).done();
    }
    case "settle":
      if (s.stage !== "monitoring") return refuse("[bad_stage] Only a deployed task can be settled by hand");
      settle(d);
      return d.done();

    // -------------------------------------------------- effects reporting back
    case "reviewers.picked":
      return reviewersPicked(d, c);
    case "turn.started": {
      const t = s.turns.find((x) => x.id === c.turnId);
      if (!t || (t.status !== "queued" && t.status !== "running")) return nothing();
      return d.emit("turn.started", { turnId: c.turnId, jobId: c.jobId, connectionId: c.connectionId, model: c.model, label: c.label }).done();
    }
    case "turn.finished":
      return turnFinished(d, c);
    case "llm.finished": {
      if (c.costUsd) d.emit("cost.added", { usd: c.costUsd });
      const index = Number(c.callId.split("-")[1]);
      if (c.callId.startsWith("cr")) councilReview(d, c.callId, s.council.reviewers[index]?.label ?? "reviewer", c.ok, c.text, c.error);
      else if (c.callId.startsWith("rr")) codeReview(d, c.callId, s.review.reviewers[index]?.label ?? "reviewer", c.ok, c.text, c.error);
      return d.done();
    }
    case "pr.opened":
    case "pr.link": {
      if (s.pr) return nothing();
      const headSha = c.type === "pr.opened" ? c.headSha : (c.headSha ?? "");
      d.emit("pr.linked", { number: c.number, url: c.url, headSha, existing: c.type === "pr.opened" ? c.existing : true });
      d.emit("watch.started", { headSha });
      if (s.stage === "pr_open") {
        d.stage("ai_review");
        d.do({ type: "reviewers.pick", kind: "code" });
      }
      return d.done();
    }
    case "review.posted":
      return d.emit("review.posted", { round: c.round, reviewId: c.reviewId, inline: c.inline, summaryOnly: c.summaryOnly }).done();
    case "guide.written":
      if (!s.pr) return nothing();
      d.emit("guide.ready", { guide: { ...c.guide, stale: c.guide.sha !== s.pr.headSha } });
      maybeAutoMerge(d);
      return d.done();
    case "watch.tick":
      d.emit("watch.timer", { at: null });
      if (s.watch?.active && s.pr) d.do({ type: "watch.read", force: c.force });
      return d.done();
    case "watch.read":
      return watchRead(d, c);
    case "watch.unchanged":
      if (!s.watch) return nothing();
      return d.emit("watch.updated", { watch: { ...s.watch, fingerprint: c.fingerprint }, nextAt: s.watch.active ? nextWatchTick(s.watch, d.now).at : null }).done();
    case "watch.failed": {
      if (!s.watch) return nothing();
      const r = watchReadFailed(s.watch, c.rateLimited, d.now);
      d.emit("watch.updated", { watch: r.next, nextAt: r.exhausted ? null : nextWatchTick(r.next, d.now).at, error: c.error.slice(0, 300) });
      if (r.exhausted) d.note("Stopped watching the PR: GitHub kept failing to answer");
      return d.done();
    }
    case "merge.finished":
      if (s.stage !== "merging") return nothing();
      if (c.merged) {
        merged(d, c.sha ?? null);
        return d.done();
      }
      d.emit("merge.failed", { error: c.error ?? "GitHub refused the merge" });
      d.stage("human_review");
      return d.note(`Merge failed: ${c.error ?? "GitHub refused the merge"}`).done();
    case "scm.pr_closed":
      if (!s.pr || ["deploying", "monitoring"].includes(s.stage)) return nothing();
      if (c.merged) {
        merged(d, c.mergeSha);
        return d.done();
      }
      if (s.activeTurn) d.do({ type: "job.cancel", turnId: s.activeTurn });
      d.emit("task.cancelled", { reason: "The pull request was closed" });
      d.stage("cancelled", "The pull request was closed");
      d.turn("cleanup", { role: "code.builder", op: "cleanup", prompt: "" });
      return d.done();
    case "scm.review":
    case "scm.poke":
      if (!s.watch?.active || !s.pr) return nothing();
      return d.do({ type: "watch.read", force: true }).done();
    case "deploy.finished":
      if (s.stage !== "deploying") return nothing();
      if (!c.ok) return d.fail(`Deploy failed: ${c.error ?? "unknown error"}`).done();
      d.emit("deploy.finished", { url: c.url ?? null });
      if (!c.url) {
        settle(d);
        return d.done();
      }
      d.stage("monitoring");
      return d.emit("monitor.started", { until: d.now + s.config.monitorWindowMin * 60_000 }).done();
    case "monitor.tick":
      if (s.stage !== "monitoring" || !s.monitor || s.monitor.regressed) return d.emit("monitor.timer", { at: null }).done();
      // Production is always probed at least once, even with a zero-length window.
      if (d.now >= s.monitor.until && s.monitor.probes > 0) {
        settle(d);
        return d.done();
      }
      d.emit("monitor.timer", { at: null });
      return d.do({ type: "monitor.probe", url: s.deployUrl ?? "" }).done();
    case "monitor.result": {
      if (s.stage !== "monitoring" || !s.monitor) return nothing();
      const failures = c.ok ? 0 : s.monitor.failures + 1;
      const regressed = failures >= MONITOR_FAILURES;
      d.emit("monitor.probed", { ok: c.ok, status: c.status, ...(c.error ? { error: c.error } : {}), nextAt: regressed ? null : Math.min(d.now + MONITOR_EVERY_MS, s.monitor.until) });
      if (regressed) {
        const evidence = c.error ?? `HTTP ${c.status}`;
        d.emit("monitor.regressed", { evidence });
        d.notify("coding.failed", `Production check failed after deploying: ${s.title}`, `${s.deployUrl}: ${evidence}`);
      } else if (c.ok && d.now >= s.monitor.until) settle(d);
      return d.done();
    }
    case "effect.failed":
      return effectFailed(d, c);

    // -------------------------------------------------- the builder's MCP tools
    case "acceptance.report":
      return d.emit("acceptance.reported", { items: c.items.slice(0, 50) }).done();
    case "human.request":
      d.emit("questions.added", { questions: [{ id: `QA${s.questions.length + 1}`, question: c.question.slice(0, 1000), why: (c.why ?? "The agent asked").slice(0, 1000), source: "agent" }] });
      return d.notify("coding.review", `The agent has a question: ${s.title}`, c.question.slice(0, 300)).done();
    case "watch.set":
      if (c.on && s.pr && !s.watch?.active) return d.emit("watch.started", { headSha: s.pr.headSha }).done();
      if (!c.on && s.watch?.active) return d.emit("watch.stopped", { reason: "agent" }).done();
      return nothing();
  }
  return nothing();
}

function reviewersPicked(d: Draft, c: Extract<Command, { type: "reviewers.picked" }>): Decision {
  const s = d.s;
  if (c.kind === "spec") {
    if (s.stage !== "council") return nothing();
    d.emit("council.reviewers", { reviewers: c.reviewers, note: c.note ?? null });
    if (!c.reviewers.length) {
      d.emit("council.finished", { clean: false, note: c.note ?? "No reviewer is connected, so the council was skipped." });
      toSpecApproval(d);
      return d.done();
    }
    if (c.estimateUsd !== undefined && c.estimateUsd > s.config.autonomy.councilBudgetUsd) {
      d.emit("council.budget_ask", { estimateUsd: c.estimateUsd });
      return d.note(`The council would cost about $${c.estimateUsd.toFixed(2)}, above this project's $${s.config.autonomy.councilBudgetUsd.toFixed(2)}: confirm to run it`).done();
    }
    councilRound(d, 1);
    return d.done();
  }
  if (s.stage !== "ai_review") return nothing();
  d.emit("review.reviewers", { reviewers: c.reviewers, note: c.note ?? null });
  if (!c.reviewers.length) toHumanReview(d);
  else reviewRound(d, 1);
  return d.done();
}

function retry(d: Draft): Decision {
  const s = d.s;
  if (s.stage !== "failed" || !s.failedStage) return refuse("[bad_stage] Only a failed task can be retried");
  d.emit("task.retried", { stage: s.failedStage });
  switch (s.failedStage) {
    case "intake":
    case "drafting":
      d.stage("drafting");
      d.turn("draft", { role: "spec.writer", op: "spec", prompt: draftPrompt({ repo: s.config.repo, title: s.title, body: s.body, docs: s.docs }) });
      break;
    case "council":
      startCouncil(d);
      break;
    case "spec_approval":
      d.stage("spec_approval");
      break;
    case "preparing":
      approve(d, "human");
      break;
    case "implementing":
      if (s.pr) startFix(d, s.fixReason ?? "human", s.fixDetail ?? "Try again: the last attempt failed.");
      else implement(d);
      break;
    case "verifying":
      verify(d);
      break;
    case "pr_open":
      d.stage("pr_open");
      d.do({ type: "pr.create" });
      break;
    case "ai_review":
      d.stage("ai_review");
      d.do({ type: "reviewers.pick", kind: "code" });
      break;
    case "human_review":
    case "merging":
      d.stage("human_review");
      break;
    case "deploying":
      d.stage("deploying");
      d.do({ type: "deploy", sha: s.mergeSha ?? s.pr?.headSha ?? "" });
      break;
    default:
      return refuse("[bad_stage] This step can't be retried");
  }
  return d.done();
}

function effectFailed(d: Draft, c: Extract<Command, { type: "effect.failed" }>): Decision {
  const s = d.s;
  const e = c.effect;
  d.emit("effect.failed", { effect: e.type, error: c.error.slice(0, 1000) });
  switch (e.type) {
    case "job.dispatch": {
      const turn = d.s.turns.find((t) => t.id === e.job.turnId);
      if (turn && (turn.status === "queued" || turn.status === "running")) turnFailed(d, { ...turn, attempt: MAX_TURN_ATTEMPTS }, { ok: false, error: c.error });
      break;
    }
    case "reviewers.pick":
      if (e.kind === "spec" && s.stage === "council") {
        d.emit("council.finished", { clean: false, note: `Couldn't pick reviewers: ${c.error}` });
        toSpecApproval(d);
      } else if (e.kind === "code" && s.stage === "ai_review") toHumanReview(d);
      break;
    case "llm.call":
      councilReview(d, e.callId, e.reviewer.label, false, undefined, c.error);
      break;
    case "review.run":
      codeReview(d, e.callId, e.reviewer.label, false, undefined, c.error);
      break;
    case "pr.create":
      if (s.stage === "pr_open") d.fail(`Couldn't open the pull request: ${c.error}`);
      break;
    case "merge":
      if (s.stage === "merging") {
        d.stage("human_review");
        d.note(`Merge failed: ${c.error}`);
      }
      break;
    case "deploy":
      if (s.stage === "deploying") d.fail(`Deploy failed: ${c.error}`);
      break;
    case "watch.read":
      return d.then(decide(d.s, { id: `${c.id}:watch`, at: c.at, type: "watch.failed", rateLimited: false, error: c.error }));
    case "monitor.probe":
      return d.then(decide(d.s, { id: `${c.id}:monitor`, at: c.at, type: "monitor.result", ok: false, status: null, error: c.error }));
    default:
      break;
  }
  return d.done();
}

/** Replays a log from the beginning: the projection is always derivable from the events. */
export function replay(events: { type: string; data: Record<string, unknown>; at: number }[]): TaskState | null {
  let s: TaskState | null = null;
  for (const e of events) {
    if (e.type === "task.created") s = evolve(s ?? (e.data.task as TaskState), e, e.at);
    else if (s) s = evolve(s, e, e.at);
  }
  return s;
}
