// Gates and the one action the task page offers next (03 §6.2, after T3's GitActionsControl.logic):
// both are read from the projection, so the server enforces exactly what the button says.
import { blockers, unresolved } from "./findings";
import { checksPending, gateChecks } from "./watch";
import type { CodeFinding, TaskState } from "./types";

export interface Gate {
  ok: boolean;
  /** Why not, said specifically ("CI is still running: 3 of 5 checks"). */
  reason: string | null;
}

const no = (reason: string): Gate => ({ ok: false, reason });
const yes: Gate = { ok: true, reason: null };

/** CI is green, or the repo has no CI (said once by the watch, not fatal). */
export function ciGate(s: TaskState): Gate {
  if (s.ciGreen) return yes;
  if (s.watch?.noChecksReported && !s.ci.length) return yes;
  const gate = gateChecks(s.ci);
  if (!gate.length) return no("Waiting for CI to report checks");
  const failing = gate.filter((c) => c.status === "failure" || c.status === "cancelled" || c.status === "action_required");
  if (failing.length) return no(`CI is failing: ${failing.map((c) => c.name).join(", ")}`);
  const pending = checksPending(s.ci);
  return no(`CI is still running: ${pending} of ${gate.length} checks`);
}

/** May this task's PR be merged now? `auto` adds the project's auto-merge requirements. */
export function mergeGate(s: TaskState, mode: "human" | "auto" = "human"): Gate {
  if (!s.pr) return no("There's no pull request yet");
  if (s.stage !== "human_review" && s.stage !== "merging") return no(s.stage === "ai_review" ? "The AI review is still running" : "The pull request isn't ready for review yet");
  if (s.activeTurn) return no("The agent is still working on the branch");
  if (s.watch?.conflicting) return no(`The branch conflicts with ${s.config.baseBranch}`);
  const ci = ciGate(s);
  if (!ci.ok) return ci;
  if (mode === "auto") {
    const req = s.config.autonomy.autoMergeRequires;
    if (req.aiReviewClean && blockers(s.findings.filter((f): f is CodeFinding => f.kind === "code")).length) return no("The AI review still has blockers");
    if (req.humanApproval && !s.humanApproved) return no("Waiting for a person to approve");
  }
  return yes;
}

/** The spec can be approved once every question is answered or skipped. */
export function approvalGate(s: TaskState): Gate {
  if (s.stage !== "spec_approval") return no("The spec isn't ready for approval");
  const open = s.questions.filter((q) => !q.skipped && !q.answer?.trim());
  return open.length ? no(`Answer or skip ${open.length} question${open.length === 1 ? "" : "s"} first`) : yes;
}

export type PrimaryAction =
  | { kind: "confirm_council"; label: string; gate: Gate }
  | { kind: "answer_questions"; label: string; gate: Gate }
  | { kind: "approve_spec"; label: string; gate: Gate }
  | { kind: "retry"; label: string; gate: Gate }
  | { kind: "merge"; label: string; gate: Gate }
  | { kind: "open_pr"; label: string; url: string; gate: Gate }
  | { kind: "view_deploy"; label: string; url: string; gate: Gate }
  | { kind: "wait"; label: string; gate: Gate };

const METHOD_LABEL = { squash: "Merge (squash)", merge: "Merge", rebase: "Merge (rebase)" } as const;

/** The header's one primary action, disabled with a specific reason when its gate doesn't hold. */
export function primaryAction(s: TaskState): PrimaryAction {
  if (s.stage === "council" && s.council.budgetAsk) return { kind: "confirm_council", label: `Run council (~$${s.council.budgetAsk.estimateUsd.toFixed(2)})`, gate: yes };
  if (s.stage === "spec_approval") {
    const open = s.questions.filter((q) => !q.skipped && !q.answer?.trim()).length;
    if (open) return { kind: "answer_questions", label: `Answer ${open} question${open === 1 ? "" : "s"}`, gate: yes };
    return { kind: "approve_spec", label: "Approve spec", gate: approvalGate(s) };
  }
  if (s.stage === "failed") return { kind: "retry", label: s.failedStage === "preparing" ? "Retry setup" : "Retry", gate: yes };
  if (s.stage === "human_review" || s.stage === "merging") {
    if (s.stage === "merging") return { kind: "merge", label: "Merging…", gate: no("Merging now") };
    return { kind: "merge", label: METHOD_LABEL[s.config.autonomy.mergeMethod], gate: mergeGate(s) };
  }
  if ((s.stage === "deploying" || s.stage === "monitoring" || s.stage === "settled") && s.deployUrl) return { kind: "view_deploy", label: "View deploy", url: s.deployUrl, gate: yes };
  if (s.pr && s.stage !== "cancelled") return { kind: "open_pr", label: "Open PR", url: s.pr.url, gate: yes };
  return { kind: "wait", label: waitingLabel(s), gate: no(waitingLabel(s)) };
}

/** What the task is doing or waiting on, in a few words. */
export function waitingLabel(s: TaskState): string {
  if (s.waiting) return s.waiting;
  const turn = s.turns.find((t) => t.id === s.activeTurn);
  switch (s.stage) {
    case "drafting":
      return "Writing the spec";
    case "council":
      return s.council.pending.length ? `Council round ${s.council.round}: ${s.council.pending.length} review${s.council.pending.length === 1 ? "" : "s"} out` : "The writer is revising the spec";
    case "preparing":
      return "Preparing the worktree";
    case "implementing":
      return turn?.purpose === "fix" ? "Fixing" : "Implementing";
    case "verifying":
      return "Running the project's checks";
    case "pr_open":
      return "Opening the pull request";
    case "ai_review":
      return `AI review round ${s.review.round}`;
    case "spec_approval":
      return "Waiting for your approval";
    case "human_review":
      return turn ? "The agent is updating the PR" : "Waiting for your review";
    case "merging":
      return "Merging";
    case "failed":
      return "Stopped";
    case "deploying":
      return "Deploying";
    case "monitoring":
      return "Watching production";
    case "settled":
      return "Done";
    case "cancelled":
      return "Cancelled";
    default:
      return "Working";
  }
}

/** Open review findings, for the Review tab's count and the gate's messages. */
export const openCodeFindings = (s: TaskState) => unresolved(s.findings.filter((f): f is CodeFinding => f.kind === "code"));
