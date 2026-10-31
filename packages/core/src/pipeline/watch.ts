// The PR watch (02 §6), ported from T3 Code's pullRequestWatch.ts: given what the watch saw last
// time and what GitHub says now, which changes are new. Pure, so every rule is a table test:
// only newly failed checks, the green gate once, comments past a watermark (with the ids at the
// boundary timestamp), never our own bot's, unknown mergeability keeps the last state, a head move
// resets check state, a cap on comment-only wakes, and failed reads pause or end the watch.
import type { CiCheck, PrDetail, Remark, WatchChange, WatchState } from "./types";

/** GitHub author_association values that mean write access to the repository. */
export const TRUSTED_ASSOCIATIONS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
export const NO_CHECKS_AFTER_MS = 15 * 60_000;
export const MAX_COMMENT_WAKES = 10;
export const MAX_FAILED_READS = 8;
export const RATE_LIMIT_PAUSE_MS = 15 * 60_000;
/** The alarm re-reads this often when the fingerprint changed, and forces a read this often regardless. */
export const WATCH_TICK_MS = 2 * 60_000;
export const WATCH_FORCE_MS = 30 * 60_000;

const FAILED = new Set(["failure", "cancelled", "action_required"]);
const GREEN = new Set(["success", "skipped"]);

export function initialWatch(headSha: string | null, now: number): WatchState {
  return {
    active: true,
    headSha,
    failedReported: [],
    passedReported: false,
    watermark: now,
    boundaryIds: [],
    conflicting: null,
    noChecksSince: null,
    noChecksReported: false,
    commentWakes: 0,
    failedReads: 0,
    pausedUntil: null,
    ciFixes: 0,
    lastReadAt: null,
    fingerprint: null,
  };
}

/** The checks the green gate looks at: the required ones, or all of them when none is required. */
export const gateChecks = (checks: CiCheck[]) => (checks.some((c) => c.required) ? checks.filter((c) => c.required) : checks);
export const checksGreen = (checks: CiCheck[]) => checks.length > 0 && gateChecks(checks).every((c) => GREEN.has(c.status));
export const checksPending = (checks: CiCheck[]) => gateChecks(checks).filter((c) => c.status === "pending").length;

export interface WatchEvaluation {
  changes: WatchChange[];
  next: WatchState;
  /** The watch should stop: the PR closed, or too many comment-only wakes. */
  exhausted: boolean;
}

export function evaluatePrWatch(state: WatchState, detail: PrDetail, remarks: Remark[], now: number): WatchEvaluation {
  const changes: WatchChange[] = [];
  let next: WatchState = { ...state, failedReads: 0, pausedUntil: null, lastReadAt: now };

  // A new head: whatever the checks said about the old one no longer holds.
  if (state.headSha !== null && detail.headSha && detail.headSha !== state.headSha) {
    changes.push({ kind: "head-moved", from: state.headSha, to: detail.headSha });
    next = { ...next, failedReported: [], passedReported: false, noChecksSince: null, noChecksReported: false };
  }
  next.headSha = detail.headSha || state.headSha;

  // Checks: only names that are failing now and weren't already reported on this head.
  const failing = detail.checks.filter((c) => FAILED.has(c.status));
  const fresh = failing.filter((c) => !next.failedReported.includes(c.name));
  if (fresh.length) changes.push({ kind: "checks-failed", names: fresh.map((c) => c.name), checks: fresh });
  // A check that went green again (re-run) can be reported again if it fails later.
  next.failedReported = failing.map((c) => c.name);
  if (!next.passedReported && checksGreen(detail.checks)) {
    changes.push({ kind: "checks-passed" });
    next.passedReported = true;
  }

  // No checks at all for a while: probably no CI. Said once, never fatal.
  if (detail.checks.length === 0) {
    next.noChecksSince = next.noChecksSince ?? now;
    if (!next.noChecksReported && now - next.noChecksSince >= NO_CHECKS_AFTER_MS) {
      changes.push({ kind: "no-checks" });
      next.noChecksReported = true;
    }
  } else next.noChecksSince = null;

  // Mergeability: GitHub's null means "still computing", which keeps the last known state.
  if (detail.mergeable !== null) {
    const conflicting = !detail.mergeable;
    if (conflicting !== (state.conflicting ?? false)) changes.push({ kind: "conflicting", conflicting });
    next.conflicting = conflicting;
  }

  // Remarks past the watermark; at the watermark itself, only ids not seen yet.
  const unseen = remarks.filter((r) => r.at > state.watermark || (r.at === state.watermark && !state.boundaryIds.includes(r.id)));
  // An approval may have no text; any other remark without text says nothing.
  const human = unseen.filter((r) => !r.bot && (r.body.trim() || (r.kind === "review" && r.state === "APPROVED")));
  const trusted = human.filter((r) => TRUSTED_ASSOCIATIONS.has(r.association));
  const ignored = human.filter((r) => !TRUSTED_ASSOCIATIONS.has(r.association));
  if (trusted.length || ignored.length) changes.push({ kind: "remarks", remarks: trusted, ignored });
  if (unseen.length) {
    const top = Math.max(...unseen.map((r) => r.at));
    const atTop = unseen.filter((r) => r.at === top).map((r) => r.id);
    next.watermark = top;
    next.boundaryIds = top === state.watermark ? [...new Set([...state.boundaryIds, ...atTop])] : atTop;
  }

  // Comment-only wakes are capped, so a chatty PR can't keep the agent busy forever.
  const commentOnly = changes.length > 0 && changes.every((c) => c.kind === "remarks");
  next.commentWakes = commentOnly ? state.commentWakes + 1 : changes.length ? 0 : state.commentWakes;

  const closed = detail.state === "closed" || detail.merged;
  const exhausted = closed || next.commentWakes >= MAX_COMMENT_WAKES;
  if (exhausted) next.active = false;
  return { changes, next, exhausted };
}

/** A read that failed: a rate limit pauses the watch; too many failures in a row end it. */
export function watchReadFailed(state: WatchState, rateLimited: boolean, now: number): { next: WatchState; exhausted: boolean } {
  const failedReads = state.failedReads + 1;
  const exhausted = failedReads >= MAX_FAILED_READS;
  return { next: { ...state, failedReads, pausedUntil: rateLimited ? now + RATE_LIMIT_PAUSE_MS : state.pausedUntil, active: !exhausted && state.active }, exhausted };
}

/** When the alarm should tick next, and whether that tick must read even if the fingerprint didn't move. */
export function nextWatchTick(state: WatchState, now: number): { at: number; force: boolean } {
  if (state.pausedUntil && state.pausedUntil > now) return { at: state.pausedUntil, force: true };
  const force = !state.lastReadAt || now - state.lastReadAt >= WATCH_FORCE_MS - WATCH_TICK_MS;
  return { at: now + WATCH_TICK_MS, force };
}
