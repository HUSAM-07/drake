// The task page's logic (02 §10, 03 §6.2), out of the components so it's unit-tested: the left
// timeline from the event log, the stage strip, the diff source picker, per-file diffs with their
// filters, the Checks tab's rows, findings by file, agent activity folded per turn, tab badges.
import { isTerminal, STAGE_TITLES, type AgentEvent, type CodeFinding, type Finding, type ModelSelection, type SpecFinding, type Stage, type TaskState, type TurnPurpose } from "@shipwith/core";
import type { TaskActivityRow, TaskEventRow } from "../../../lib/api";

export type ItemStatus = "done" | "active" | "failed" | "pending";
export type TabId = "spec" | "changes" | "checks" | "review" | "preview" | "activity";

export interface TimelineItem {
  id: string;
  kind: "stage" | "council" | "turn" | "checks" | "pr" | "review" | "failover" | "merge" | "deploy" | "monitor" | "error" | "question";
  title: string;
  detail?: string;
  at: number;
  status: ItemStatus;
  /** The tab that shows this item's detail. */
  tab?: TabId;
}

export const TURN_TITLES: Record<TurnPurpose, string> = {
  draft: "Drafted the spec",
  revise: "Revised the spec",
  council_review: "Reviewed the spec",
  prepare: "Prepared the worktree",
  build: "Implemented the spec",
  fix: "Fix turn",
  verify: "Ran the checks",
  code_review: "Reviewed the code",
  rebase: "Rebased on the base branch",
  cleanup: "Cleaned up",
};

const REASON: Record<string, string> = { verify: "checks failed", review: "AI review", ci: "CI failed", remarks: "PR comments", conflict: "merge conflict", human: "your feedback" };

/** The left timeline: what happened, newest last, each linked to the tab with its detail. */
export function timeline(s: TaskState, events: TaskEventRow[]): TimelineItem[] {
  const items: TimelineItem[] = [];
  const turns = new Map(s.turns.map((t) => [t.id, t]));
  for (const e of events) {
    const d = e.data;
    const id = `e${e.seq}`;
    switch (e.type) {
      case "council.round_started":
        items.push({ id, kind: "council", title: `Council round ${d.round}`, detail: `${(d.pending as string[]).length} reviewer${(d.pending as string[]).length === 1 ? "" : "s"}`, at: e.at, status: "done", tab: "spec" });
        break;
      case "council.finished":
        items.push({ id, kind: "council", title: d.clean ? "Council: no blockers" : "Council finished", ...(d.note ? { detail: String(d.note) } : {}), at: e.at, status: "done", tab: "spec" });
        break;
      case "turn.queued": {
        const t = turns.get((d.turn as { id: string }).id);
        if (!t || t.purpose === "council_review" || t.purpose === "code_review") break;
        const status: ItemStatus = t.status === "completed" ? "done" : t.status === "failed" ? "failed" : t.status === "cancelled" ? "pending" : "active";
        const title = t.purpose === "fix" && t.reason ? `Fix: ${REASON[t.reason] ?? t.reason}` : TURN_TITLES[t.purpose];
        const detail = [t.label, t.attempt > 1 ? `attempt ${t.attempt}` : null, t.status === "failed" ? t.error : t.summary].filter(Boolean).join(" · ");
        items.push({ id: `turn-${t.id}`, kind: "turn", title, ...(detail ? { detail: detail.slice(0, 160) } : {}), at: e.at, status, tab: t.purpose === "verify" ? "checks" : t.purpose === "draft" || t.purpose === "revise" ? "spec" : "activity" });
        break;
      }
      case "failover":
        items.push({ id, kind: "failover", title: "Failed over", detail: `${d.from}: ${String(d.reason).slice(0, 120)}`, at: e.at, status: "done", tab: "activity" });
        break;
      case "checks.verified": {
        const checks = d.checks as { exitCode: number }[];
        const red = checks.filter((c) => c.exitCode !== 0).length;
        items.push({ id, kind: "checks", title: red ? `${red} check${red === 1 ? "" : "s"} failed` : "Checks passed", detail: `${checks.length - red} of ${checks.length}`, at: e.at, status: red ? "failed" : "done", tab: "checks" });
        break;
      }
      case "pr.linked":
        items.push({ id, kind: "pr", title: `${d.existing ? "Linked" : "Opened"} PR #${d.number}`, at: e.at, status: "done", tab: "changes" });
        break;
      case "review.round_finished":
        items.push({ id, kind: "review", title: `AI review round ${d.round}`, detail: d.clean ? "No blockers" : (d.note ? String(d.note) : "Blockers found"), at: e.at, status: d.clean ? "done" : "failed", tab: "review" });
        break;
      case "ci.failed":
        items.push({ id, kind: "checks", title: "CI failed", detail: (d.names as string[]).join(", "), at: e.at, status: "failed", tab: "checks" });
        break;
      case "merged":
        items.push({ id, kind: "merge", title: "Merged", at: e.at, status: "done" });
        break;
      case "deploy.finished":
        items.push({ id, kind: "deploy", title: "Deployed", ...(d.url ? { detail: String(d.url) } : {}), at: e.at, status: "done", tab: "preview" });
        break;
      case "monitor.regressed":
        items.push({ id, kind: "monitor", title: "Production check failed", detail: String(d.evidence), at: e.at, status: "failed" });
        break;
      case "task.failed":
        items.push({ id, kind: "error", title: `Failed in ${STAGE_TITLES[d.stage as Stage] ?? d.stage}`, detail: String(d.error).slice(0, 200), at: e.at, status: "failed" });
        break;
      case "questions.added":
        items.push({ id, kind: "question", title: "The agent asked a question", detail: String((d.questions as { question: string }[])[0]?.question ?? ""), at: e.at, status: "done", tab: "spec" });
        break;
      case "stage.changed":
        if (d.to === "settled" || d.to === "cancelled") items.push({ id, kind: "stage", title: STAGE_TITLES[d.to as Stage], ...(d.reason ? { detail: String(d.reason) } : {}), at: e.at, status: d.to === "settled" ? "done" : "pending" });
        break;
    }
  }
  return items;
}

/** The stages a task moves through, for the strip under the header. */
const STRIP: { stages: Stage[]; label: string }[] = [
  { stages: ["intake", "drafting", "council", "spec_approval"], label: "Spec" },
  { stages: ["preparing", "implementing", "verifying"], label: "Build" },
  { stages: ["pr_open", "ai_review", "human_review", "merging"], label: "Review" },
  { stages: ["deploying", "monitoring"], label: "Ship" },
  { stages: ["settled"], label: "Done" },
];

export function stageStrip(s: TaskState): { label: string; status: ItemStatus }[] {
  const stage = s.stage === "failed" ? (s.failedStage ?? "drafting") : s.stage;
  const at = s.stage === "cancelled" ? -1 : STRIP.findIndex((x) => x.stages.includes(stage));
  return STRIP.map((x, i) => ({ label: x.label, status: i < at ? "done" : i === at ? (s.stage === "failed" ? "failed" : stage === "settled" ? "done" : "active") : "pending" }));
}

// ---------------------------------------------------------------- Changes

export interface DiffSource {
  value: string;
  label: string;
}

/** All changes, the latest turn, each turn, each commit (03 §6.2's source picker). */
export function diffSources(turns: { id: string; sha: string; purpose: TurnPurpose; summary: string | null }[]): DiffSource[] {
  if (!turns.length) return [{ value: "all", label: "All changes" }];
  return [
    { value: "all", label: "All changes" },
    { value: "latest", label: "Latest turn" },
    ...turns.map((t, i) => ({ value: `turn:${t.id}`, label: `Turn ${i + 1}: ${t.purpose === "build" ? "build" : t.purpose === "rebase" ? "rebase" : "fix"}` })),
    ...turns.map((t) => ({ value: `commit:${t.sha}`, label: `Commit ${t.sha.slice(0, 7)}` })),
  ];
}

export interface FileChange {
  path: string;
  /** The hunks, as FileDiff takes them (from the first @@). */
  patch: string;
  added: number;
  removed: number;
  isTest: boolean;
  /** Only whitespace changed. */
  whitespaceOnly: boolean;
  status: "added" | "deleted" | "modified" | "renamed";
}

const TEST_FILE = /(^|\/)(__tests__|tests?|spec|e2e)\/|\.(test|spec)\.[a-z]+$|_test\.(go|py)$/i;
export const isTestFile = (path: string) => TEST_FILE.test(path);

/** A unified diff (git, GitHub compare) split per file. */
export function splitDiff(diff: string): FileChange[] {
  const out: FileChange[] = [];
  const blocks = diff.split(/^diff --git /m).filter((b) => b.trim());
  for (const block of blocks) {
    const lines = block.split("\n");
    const header = /^a\/(.+?) b\/(.+)$/.exec(lines[0] ?? "");
    let path = header?.[2] ?? "";
    let status: FileChange["status"] = "modified";
    const at = lines.findIndex((l) => l.startsWith("@@"));
    for (const l of lines.slice(1, at < 0 ? undefined : at)) {
      if (l.startsWith("new file")) status = "added";
      else if (l.startsWith("deleted file")) status = "deleted";
      else if (l.startsWith("rename to ")) {
        status = "renamed";
        path = l.slice(10);
      } else if (l.startsWith("+++ ") && l !== "+++ /dev/null") path = l.slice(4).replace(/^b\//, "");
      else if (l.startsWith("--- ") && status === "deleted") path = l.slice(4).replace(/^a\//, "");
    }
    const body = at < 0 ? [] : lines.slice(at).filter((l, i, all) => !(i === all.length - 1 && l === ""));
    const added = body.filter((l) => l.startsWith("+")).map((l) => l.slice(1));
    const removed = body.filter((l) => l.startsWith("-")).map((l) => l.slice(1));
    const squash = (xs: string[]) => xs.map((x) => x.replace(/\s+/g, "")).filter(Boolean).sort().join("\n");
    out.push({ path, patch: body.join("\n"), added: added.length, removed: removed.length, isTest: isTestFile(path), whitespaceOnly: (added.length > 0 || removed.length > 0) && squash(added) === squash(removed), status });
  }
  return out;
}

export function visibleFiles(files: FileChange[], opts: { hideTests: boolean; hideWhitespace: boolean }): FileChange[] {
  return files.filter((f) => !(opts.hideTests && f.isTest) && !(opts.hideWhitespace && f.whitespaceOnly));
}

/** A comment on a diff line, carried as a chip into the feedback box. */
export interface LineComment {
  path: string;
  line: number;
  text: string;
}

/** The feedback a person sends with Request changes: their words, then each line comment. */
export function feedbackText(note: string, comments: LineComment[]): string {
  const parts = [note.trim(), ...comments.map((c) => `- ${c.path}:${c.line}: ${c.text.trim()}`)].filter(Boolean);
  return parts.join("\n");
}

// ---------------------------------------------------------------- Checks

export interface CheckRow {
  key: string;
  source: "verify" | "ci";
  name: string;
  status: "passed" | "failed" | "running" | "skipped";
  detail: string;
  tail?: string;
  url?: string;
}

const CI_STATUS = { success: "passed", skipped: "skipped", pending: "running", failure: "failed", cancelled: "failed", action_required: "failed" } as const;

/** Verify results and GitHub checks, failures first; the first failure is the one to expand. */
export function checkRows(s: TaskState): CheckRow[] {
  const rows: CheckRow[] = [
    ...s.checks.map((c): CheckRow => ({ key: `v:${c.name}`, source: "verify", name: c.name, status: c.exitCode === 0 ? "passed" : "failed", detail: `${c.command} · exit ${c.exitCode} · ${(c.durationMs / 1000).toFixed(1)}s`, ...(c.tail ? { tail: c.tail } : {}) })),
    ...s.ci.map((c): CheckRow => ({ key: `c:${c.name}`, source: "ci", name: c.name, status: CI_STATUS[c.status], detail: c.required ? "Required" : "GitHub check", ...(c.tail ? { tail: c.tail } : {}), url: c.url })),
  ];
  const order = { failed: 0, running: 1, passed: 2, skipped: 3 };
  return rows.sort((a, b) => order[a.status] - order[b.status]);
}

// ---------------------------------------------------------------- Review

const SEV = { blocker: 0, major: 1, minor: 2, nit: 3 } as const;

export function findingsByFile(findings: Finding[]): { file: string; findings: CodeFinding[] }[] {
  const code = findings.filter((f): f is CodeFinding => f.kind === "code");
  const files = new Map<string, CodeFinding[]>();
  for (const f of code) files.set(f.file, [...(files.get(f.file) ?? []), f]);
  const rank = (fs: CodeFinding[]) => Math.min(...fs.map((f) => (f.status === "open" || f.status === "disputed" ? SEV[f.severity] : 10)));
  return [...files]
    .map(([file, fs]) => ({ file, findings: fs.sort((a, b) => SEV[a.severity] - SEV[b.severity] || a.line - b.line) }))
    .sort((a, b) => rank(a.findings) - rank(b.findings) || a.file.localeCompare(b.file));
}

export const specFindings = (findings: Finding[]) => findings.filter((f): f is SpecFinding => f.kind === "spec");

// ---------------------------------------------------------------- Activity

export interface TurnActivity {
  turnId: string;
  title: string;
  label?: string;
  status: ItemStatus;
  rows: { key: string; event: AgentEvent }[];
  usage: { tokensIn: number; tokensOut: number; costUsd: number | null } | null;
}

/** Agent events folded per turn: each item's latest state, in first-seen order; usage per turn. */
export function activityByTurn(s: TaskState, activity: TaskActivityRow[]): TurnActivity[] {
  const byTurn = new Map<string, { rows: Map<string, { seq: number; event: AgentEvent }>; usage: TurnActivity["usage"] }>();
  for (const a of activity) {
    const t = byTurn.get(a.turnId) ?? { rows: new Map(), usage: null };
    byTurn.set(a.turnId, t);
    const e = a.event;
    if (e.type === "usage.updated") t.usage = { tokensIn: e.tokensIn, tokensOut: e.tokensOut, costUsd: e.costUsd };
    else if (e.type === "message.updated" || e.type === "item.updated") t.rows.set(e.id, { seq: t.rows.get(e.id)?.seq ?? a.seq, event: e });
    else if (e.type === "turn.terminal" && e.status === "failed") t.rows.set("terminal", { seq: a.seq, event: e });
  }
  return s.turns
    .filter((t) => byTurn.has(t.id))
    .map((t) => {
      const x = byTurn.get(t.id)!;
      return {
        turnId: t.id,
        title: t.purpose === "fix" && t.reason ? `Fix: ${REASON[t.reason] ?? t.reason}` : TURN_TITLES[t.purpose],
        ...(t.label ? { label: t.label } : {}),
        status: t.status === "completed" ? "done" : t.status === "failed" ? "failed" : t.status === "running" ? "active" : "pending",
        rows: [...x.rows].sort((a, b) => a[1].seq - b[1].seq).map(([key, r]) => ({ key, event: r.event })),
        usage: x.usage,
      };
    });
}

/** Adds a live event (from the socket) to the activity list, as the server would have stored it. */
export function appendActivity(list: TaskActivityRow[], turnId: string, event: AgentEvent): TaskActivityRow[] {
  if (event.type === "output.delta") return list;
  // A message being written replaces its last draft (the server keeps only the finished one).
  if (event.type === "message.updated") {
    const i = list.findLastIndex((r) => r.turnId === turnId && r.event.type === "message.updated" && r.event.id === event.id && !r.event.done);
    if (i >= 0) return list.with(i, { ...list[i], event, at: Date.now() });
  }
  const seq = (list.at(-1)?.seq ?? 0) + 0.001;
  return [...list, { seq, turnId, event, at: Date.now() }];
}

// ---------------------------------------------------------------- tabs

export function tabBadges(s: TaskState): Partial<Record<TabId, { count: number; tone: "warn" | "info" }>> {
  const openQuestions = s.questions.filter((q) => !q.skipped && !q.answer?.trim()).length;
  const failing = checkRows(s).filter((r) => r.status === "failed").length;
  const openCode = s.findings.filter((f) => f.kind === "code" && (f.status === "open" || f.status === "disputed")).length;
  return {
    ...(openQuestions ? { spec: { count: openQuestions, tone: "warn" as const } } : {}),
    ...(failing ? { checks: { count: failing, tone: "warn" as const } } : {}),
    ...(openCode ? { review: { count: openCode, tone: "info" as const } } : {}),
  };
}

/** The tab to open first: what needs the person now. */
export function defaultTab(s: TaskState): TabId {
  if (s.stage === "spec_approval" || s.stage === "drafting" || s.stage === "council" || s.stage === "intake") return "spec";
  if (s.stage === "human_review" || s.stage === "ai_review") return "review";
  if (s.stage === "verifying" || (s.stage === "failed" && s.failedStage === "verifying")) return "checks";
  if (s.stage === "monitoring" || s.stage === "deploying") return "preview";
  return "activity";
}

/**
 * The header's builder picker: the person's pick, else what the code.builder role last ran on
 * (null before a builder turn: the picker shows "Builder from your roles"). Locked once the task ends.
 */
export function builderPick(s: TaskState): { value: ModelSelection[]; chosen: boolean; editable: boolean } {
  const editable = !isTerminal(s.stage);
  if (s.builder) return { value: [s.builder], chosen: true, editable };
  const last = s.turns.findLast((t) => (t.purpose === "build" || t.purpose === "fix" || t.purpose === "rebase") && t.connectionId && t.model);
  return { value: last ? [{ connectionId: last.connectionId!, model: last.model! }] : [], chosen: false, editable };
}
