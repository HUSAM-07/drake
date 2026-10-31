// Spec-to-PR v2 (docs/plans/next-phase/02-pipeline.md): the stages, the task's projection, and the
// three things that flow through a SpecTask: commands in (from people, jobs, webhooks and the
// alarm), domain events out (the audit log), and effects (everything external, run by the outbox).
// Pure types: the server persists them, `decide()` produces them, the web renders them.
import type { ModelSelection, RunFailure } from "../runtime/types";
import type { RoleId } from "../runtime/roles";

export type Stage =
  | "intake"
  | "drafting"
  | "council"
  | "spec_approval"
  | "preparing"
  | "implementing"
  | "verifying"
  | "pr_open"
  | "ai_review"
  | "human_review"
  | "merging"
  | "deploying"
  | "monitoring"
  | "settled"
  | "failed"
  | "cancelled";

export const STAGES: Stage[] = ["intake", "drafting", "council", "spec_approval", "preparing", "implementing", "verifying", "pr_open", "ai_review", "human_review", "merging", "deploying", "monitoring", "settled", "failed", "cancelled"];
/** No more work will happen (a failed task can still be retried). */
export const isTerminal = (s: Stage) => s === "settled" || s === "cancelled";

export const STAGE_TITLES: Record<Stage, string> = {
  intake: "New",
  drafting: "Writing spec",
  council: "Spec council",
  spec_approval: "Spec approval",
  preparing: "Preparing",
  implementing: "Implementing",
  verifying: "Verifying",
  pr_open: "Opening PR",
  ai_review: "AI review",
  human_review: "Your review",
  merging: "Merging",
  deploying: "Deploying",
  monitoring: "Monitoring",
  settled: "Settled",
  failed: "Failed",
  cancelled: "Cancelled",
};

// ------------------------------------------------------------------ project policy (02 §7)

export interface Autonomy {
  specApproval: "human" | "auto_when_council_clean";
  merge: "human" | "auto";
  autoMergeRequires: { ciGreen: true; aiReviewClean: boolean; humanApproval: boolean };
  mergeMethod: "squash" | "merge" | "rebase";
  maxFixRounds: { verify: number; review: number; ci: number };
  councilBudgetUsd: number;
  removeAgentTrailersOnMerge: boolean;
}

/** Human merges by default (open question O4); auto-merge is a per-project opt-in. */
export const DEFAULT_AUTONOMY: Autonomy = {
  specApproval: "human",
  merge: "human",
  autoMergeRequires: { ciGreen: true, aiReviewClean: true, humanApproval: false },
  mergeMethod: "squash",
  maxFixRounds: { verify: 2, review: 3, ci: 3 },
  councilBudgetUsd: 2,
  removeAgentTrailersOnMerge: false,
};

const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);
const count = (v: unknown, d: number, max = 10) => (Number.isInteger(v) && (v as number) >= 0 ? Math.min(v as number, max) : d);

/** A project's stored autonomy (any shape) as a full, bounded policy. */
export function parseAutonomy(raw: unknown): Autonomy {
  const a = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const d = DEFAULT_AUTONOMY;
  const req = a.autoMergeRequires ?? {};
  const fix = a.maxFixRounds ?? {};
  return {
    specApproval: pick(a.specApproval, ["human", "auto_when_council_clean"] as const, d.specApproval),
    merge: pick(a.merge, ["human", "auto"] as const, d.merge),
    autoMergeRequires: { ciGreen: true, aiReviewClean: typeof req.aiReviewClean === "boolean" ? req.aiReviewClean : d.autoMergeRequires.aiReviewClean, humanApproval: typeof req.humanApproval === "boolean" ? req.humanApproval : d.autoMergeRequires.humanApproval },
    mergeMethod: pick(a.mergeMethod, ["squash", "merge", "rebase"] as const, d.mergeMethod),
    maxFixRounds: { verify: count(fix.verify, d.maxFixRounds.verify), review: count(fix.review, d.maxFixRounds.review), ci: count(fix.ci, d.maxFixRounds.ci) },
    councilBudgetUsd: typeof a.councilBudgetUsd === "number" && a.councilBudgetUsd >= 0 ? Math.min(a.councilBudgetUsd, 100) : d.councilBudgetUsd,
    removeAgentTrailersOnMerge: a.removeAgentTrailersOnMerge === true,
  };
}

/** A project check (02 §4): configured, or detected by the runner from the repo when `checks` is null. */
export interface CheckSpec {
  name: string;
  command: string;
}

/** What a task snapshots from its project when it's created, so later project edits don't change a run. */
export interface TaskConfig {
  repo: string;
  baseBranch: string;
  branch: string;
  autonomy: Autonomy;
  deploy: "none" | "managed";
  /** `projects.coding.setup`, e.g. `pnpm i`. */
  setup: string | null;
  /** null: detect from package.json / Cargo.toml / pyproject / go.mod. */
  checks: CheckSpec[] | null;
  /** How long production is watched after a deploy. */
  monitorWindowMin: number;
}

// ------------------------------------------------------------------ the council and review findings

export type SpecSeverity = "blocker" | "major" | "minor";
export type CodeSeverity = "blocker" | "major" | "minor" | "nit";
export type FindingStatus = "open" | "fixed" | "disputed" | "wontfix";

export interface ReviewerRef {
  connectionId: string;
  model: string;
  label: string;
  vendor: string;
  family: "api" | "agent";
}

export interface SpecFinding {
  kind: "spec";
  id: string;
  severity: SpecSeverity;
  section: string;
  quote?: string;
  problem: string;
  proposal: string;
  /** Reviewers that raised it (labels), after dedupe. */
  raisedBy: string[];
  round: number;
  status: FindingStatus;
  /** The writer's answer ("fixed in v2" or why it's disputed). */
  response?: string;
  /** The spec version that fixed it. */
  fixedIn?: number;
  /** A reviewer closed it (a writer's "fixed" alone is a claim the next round checks). */
  verified?: boolean;
}

export interface CodeFinding {
  kind: "code";
  id: string;
  severity: CodeSeverity;
  file: string;
  line: number;
  endLine?: number;
  title: string;
  body: string;
  suggestion?: string;
  confidence: "high" | "medium";
  raisedBy: string[];
  round: number;
  status: FindingStatus;
  response?: string;
  /** Not on a line of the diff: posted in the review summary instead of inline. */
  outOfHunk?: boolean;
  /** A reviewer closed it (the builder's "fixed" alone is a claim the next round checks). */
  verified?: boolean;
}

export type Finding = SpecFinding | CodeFinding;

export interface Question {
  id: string;
  question: string;
  why: string;
  options?: string[];
  /** Who asked: a reviewer label, "dispute" (a blocker still disputed at the cap) or "agent" (request_human). */
  source: string;
  answer?: string | null;
  skipped?: boolean;
}

export interface ReviewStop {
  file: string;
  startLine: number;
  endLine: number;
  why: string;
  attention?: "tradeoff" | "contract" | "product" | "risk" | "security";
}

export interface ReviewGuide {
  sha: string;
  summary: string;
  stops: ReviewStop[];
  notes: string[];
  /** The head moved since it was written. */
  stale?: boolean;
}

// ------------------------------------------------------------------ build, verify, checks

export type TurnPurpose = "draft" | "revise" | "council_review" | "prepare" | "build" | "fix" | "verify" | "code_review" | "rebase" | "cleanup";
/** Why a fix turn runs: it decides where the task goes once the fix verifies. */
export type FixReason = "verify" | "review" | "ci" | "remarks" | "conflict" | "human";

export interface CheckResult {
  name: string;
  command: string;
  exitCode: number;
  durationMs: number;
  /** Last 200 lines, redacted. */
  tail: string;
}

export type CiStatus = "pending" | "success" | "failure" | "cancelled" | "action_required" | "skipped";

export interface CiCheck {
  id?: number;
  name: string;
  required: boolean;
  status: CiStatus;
  url: string;
  /** The failing log's last lines (Actions jobs), fetched with a failed read. */
  tail?: string;
}

export interface TurnRecord {
  id: string;
  purpose: TurnPurpose;
  /** Fix turns: why. */
  reason?: FixReason;
  attempt: number;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  role?: RoleId;
  connectionId?: string;
  model?: string;
  label?: string;
  jobId?: string;
  /** Connections this turn already failed on (failover skips them). */
  excluded?: string[];
  sha?: string;
  summary?: string;
  error?: string;
  startedAt: number;
  finishedAt?: number;
}

export interface Acceptance {
  item: string;
  done: boolean;
  note?: string;
}

// ------------------------------------------------------------------ PR watch (02 §6)

export interface Remark {
  id: string;
  kind: "review" | "review_comment" | "issue_comment";
  author: string;
  association: string;
  body: string;
  at: number;
  /** Our own bot wrote it. */
  bot?: boolean;
  path?: string;
  line?: number;
  /** A review's state (APPROVED, CHANGES_REQUESTED, COMMENTED). */
  state?: string;
}

export interface PrDetail {
  headSha: string;
  state: "open" | "closed";
  merged: boolean;
  /** GitHub's mergeable flag: null while it computes. */
  mergeable: boolean | null;
  checks: CiCheck[];
}

export interface WatchState {
  active: boolean;
  headSha: string | null;
  /** Names of checks already reported as failed on this head. */
  failedReported: string[];
  passedReported: boolean;
  /** Remarks: everything at or before `watermark` was seen, plus these ids at exactly that time. */
  watermark: number;
  boundaryIds: string[];
  conflicting: boolean | null;
  /** When the head was first seen without any checks (for "no CI configured"). */
  noChecksSince: number | null;
  noChecksReported: boolean;
  /** Wakes in a row that found only comments. */
  commentWakes: number;
  failedReads: number;
  pausedUntil: number | null;
  /** CI fix turns on this head lineage. */
  ciFixes: number;
  lastReadAt: number | null;
  fingerprint: string | null;
}

export type WatchChange =
  | { kind: "checks-failed"; names: string[]; checks: CiCheck[] }
  | { kind: "checks-passed" }
  | { kind: "remarks"; remarks: Remark[]; ignored: Remark[] }
  | { kind: "conflicting"; conflicting: boolean }
  | { kind: "no-checks" }
  | { kind: "head-moved"; from: string | null; to: string };

// ------------------------------------------------------------------ the projection

export interface TaskState {
  id: string;
  accountId: string;
  projectId: string;
  title: string;
  body: string;
  docs: { name: string; text: string }[];
  stage: Stage;
  config: TaskConfig;
  spec: string | null;
  specVersion: number;
  questions: Question[];
  council: {
    round: number;
    reviewers: ReviewerRef[];
    /** Reviews still out in this round (call or turn ids). */
    pending: string[];
    note: string | null;
    /** Waiting for the user to accept the estimate. */
    budgetAsk: { estimateUsd: number } | null;
    /** Reviews that came back as valid reviews in this round. */
    okThisRound: number;
    clean: boolean;
  };
  findings: Finding[];
  turns: TurnRecord[];
  activeTurn: string | null;
  fixRounds: { verify: number; review: number; ci: number };
  /** The fix that brought the task back to implementing, and fixes waiting for the current turn. */
  fixReason: FixReason | null;
  /** What the current fix is about (failing CI tails, the comments, the person's feedback). */
  fixDetail: string | null;
  pendingFixes: { reason: FixReason; detail: string }[];
  checks: CheckResult[];
  ci: CiCheck[];
  ciGreen: boolean;
  pr: { number: number; url: string; headSha: string } | null;
  review: {
    /** Reviewers were picked (none may be connected). */
    picked: boolean;
    round: number;
    reviewers: ReviewerRef[];
    pending: string[];
    okThisRound: number;
    /** The head the last round reviewed (the next round sees only what changed since). */
    lastSha: string | null;
    posted: number[];
    clean: boolean;
    guide: ReviewGuide | null;
    note: string | null;
  };
  watch: WatchState | null;
  humanApproved: boolean;
  acceptance: Acceptance[];
  mergeSha: string | null;
  deployUrl: string | null;
  monitor: { until: number; probes: number; failures: number; lastStatus: number | null; regressed: string | null } | null;
  /** When the alarm should issue a tick command. */
  timers: { watch: number | null; monitor: number | null };
  error: string | null;
  failedStage: Stage | null;
  /** What the task waits on, for the header ("Waiting for your runner"). */
  waiting: string | null;
  /** The person's pick for the builder's turns, ahead of the project's code.builder role (null: the role). */
  builder?: ModelSelection | null;
  costUsd: number;
  createdAt: number;
  updatedAt: number;
}

// ------------------------------------------------------------------ commands (idempotent by id)

/** What a finished job reports (JobResult, narrowed to what the pipeline reads). */
export interface TurnOutcome {
  ok: boolean;
  text?: string;
  sha?: string;
  changedFiles?: number;
  error?: string;
  failure?: RunFailure;
  checks?: CheckResult[];
  costUsd?: number | null;
  diffStat?: string;
}

export type CommandBody =
  | { type: "task.create"; task: Pick<TaskState, "id" | "accountId" | "projectId" | "title" | "body" | "docs" | "config"> }
  // people (the task page, the API)
  | { type: "spec.edit"; spec: string; baseVersion: number }
  | { type: "question.answer"; questionId: string; answer?: string; skip?: boolean }
  | { type: "council.confirm" }
  | { type: "spec.approve" }
  | { type: "spec.request_changes"; feedback: string }
  | { type: "pr.approve" }
  | { type: "pr.request_changes"; feedback: string }
  | { type: "merge.request" }
  | { type: "retry" }
  | { type: "cancel" }
  | { type: "settle" }
  | { type: "builder.set"; builder: ModelSelection | null }
  // effects reporting back
  | { type: "reviewers.picked"; kind: "spec" | "code"; reviewers: ReviewerRef[]; note?: string | null; estimateUsd?: number }
  | { type: "turn.started"; turnId: string; jobId: string; connectionId?: string; model?: string; label?: string }
  | { type: "turn.finished"; turnId: string; outcome: TurnOutcome }
  | { type: "llm.finished"; callId: string; ok: boolean; text?: string; error?: string; costUsd?: number }
  | { type: "pr.opened"; number: number; url: string; headSha: string; existing: boolean }
  | { type: "review.posted"; round: number; reviewId: number | null; inline: number; summaryOnly: number }
  | { type: "watch.read"; detail: PrDetail; remarks: Remark[]; fingerprint: string | null }
  | { type: "watch.unchanged"; fingerprint: string | null }
  | { type: "watch.failed"; rateLimited: boolean; error: string }
  | { type: "merge.finished"; merged: boolean; sha?: string; error?: string }
  | { type: "deploy.finished"; ok: boolean; url?: string | null; error?: string }
  | { type: "monitor.result"; ok: boolean; status: number | null; error?: string }
  | { type: "guide.written"; guide: ReviewGuide }
  | { type: "effect.failed"; effectId: string; effect: Effect; error: string }
  // the alarm
  | { type: "watch.tick"; force: boolean }
  | { type: "monitor.tick" }
  // GitHub (webhooks, already parsed and attributed)
  | { type: "scm.pr_closed"; merged: boolean; mergeSha: string | null }
  | { type: "scm.review"; state: string; body: string; reviewer: string; association: string }
  | { type: "scm.poke"; reason: string }
  // the builder, through the orchestration MCP tools (02 §9)
  | { type: "acceptance.report"; items: Acceptance[] }
  | { type: "human.request"; question: string; why?: string }
  | { type: "pr.link"; number: number; url: string; headSha?: string }
  | { type: "watch.set"; on: boolean };

export type Command = CommandBody & { id: string; at: number };
export type CommandType = CommandBody["type"];

/** Commands a person may send from the task page (everything else comes from inside). */
export const USER_COMMANDS: CommandType[] = ["spec.edit", "question.answer", "council.confirm", "spec.approve", "spec.request_changes", "pr.approve", "pr.request_changes", "merge.request", "retry", "cancel", "settle", "builder.set"];

// ------------------------------------------------------------------ events (the audit log)

export interface DomainEvent {
  type: string;
  data: Record<string, unknown>;
}

// ------------------------------------------------------------------ effects (the outbox)

export interface JobSpec {
  turnId: string;
  purpose: TurnPurpose;
  /** The role whose chain picks the connection; or a fixed reviewer. */
  role?: RoleId;
  reviewer?: ReviewerRef;
  op: "spec" | "build" | "prepare" | "verify" | "review" | "rebase" | "cleanup";
  prompt: string;
  /** Connections already tried in this turn (failover skips them). */
  exclude?: string[];
  /** Why the work moved to another link: prepends a handoff to the prompt. */
  handoff?: string;
  /** Fix turns may finish without changes (their checks now pass). */
  allowEmpty?: boolean;
  setup?: string | null;
  checks?: CheckSpec[] | null;
  /** Wait for a usage window to reset before sending. */
  notBefore?: number;
}

export type Effect =
  | { type: "job.dispatch"; job: JobSpec }
  | { type: "job.cancel"; turnId: string }
  | { type: "reviewers.pick"; kind: "spec" | "code" }
  /** A council review on an api connection, called from the server. */
  | { type: "llm.call"; callId: string; purpose: "council.review"; reviewer: ReviewerRef; system: string; prompt: string; round: number }
  /** A code review on an api connection: the handler fetches the diff `from`…`to` from GitHub first. */
  | { type: "review.run"; callId: string; reviewer: ReviewerRef; round: number; from: string; to: string; open: string[] }
  /** The review guide for the head (a `fast` model, else one stop per file). */
  | { type: "guide.write"; sha: string }
  | { type: "pr.create" }
  | { type: "review.post"; round: number; event: "COMMENT" | "REQUEST_CHANGES"; body: string; findings: string[]; key: string }
  | { type: "pr.comment"; key: string; body: string }
  | { type: "watch.read"; force: boolean }
  | { type: "merge"; method: Autonomy["mergeMethod"]; sha: string }
  | { type: "deploy"; sha: string }
  | { type: "monitor.probe"; url: string }
  | { type: "notify"; kind: "coding.review" | "coding.failed" | "coding.deployed"; title: string; body: string };

/** Replay-safe effects re-run after a crash; process-bound ones are retired and re-dispatched as a new attempt. */
export const PROCESS_BOUND: Effect["type"][] = ["job.dispatch"];
export const isProcessBound = (t: Effect["type"]) => PROCESS_BOUND.includes(t);

export interface Decision {
  events: DomainEvent[];
  effects: Effect[];
  /** A refused command ("[code] message"): nothing is committed but the receipt. */
  error?: string;
}
