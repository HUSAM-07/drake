// evaluatePrWatch: the cases from T3 Code's pullRequestWatch tests, as a table over (state, detail,
// remarks, now). Plus the read-failure rules and the alarm's cadence.
import { describe, expect, it } from "vitest";
import { evaluatePrWatch, initialWatch, MAX_COMMENT_WAKES, MAX_FAILED_READS, nextWatchTick, NO_CHECKS_AFTER_MS, RATE_LIMIT_PAUSE_MS, WATCH_FORCE_MS, WATCH_TICK_MS, watchReadFailed, type CiCheck, type PrDetail, type Remark, type WatchState } from "../src";

const T0 = 1_000_000;
const check = (name: string, status: CiCheck["status"], required = false): CiCheck => ({ name, status, required, url: `https://ci/${name}` });
const detail = (over: Partial<PrDetail> = {}): PrDetail => ({ headSha: "a1", state: "open", merged: false, mergeable: true, checks: [], ...over });
const remark = (id: string, at: number, over: Partial<Remark> = {}): Remark => ({ id, kind: "issue_comment", author: "dev", association: "MEMBER", body: `comment ${id}`, at, ...over });
const kinds = (r: ReturnType<typeof evaluatePrWatch>) => r.changes.map((c) => c.kind);

/** Runs reads in order, threading the state. */
function reads(steps: { d?: Partial<PrDetail>; r?: Remark[]; at?: number }[], start: WatchState = initialWatch("a1", T0)) {
  let s = start;
  return steps.map((step, i) => {
    const out = evaluatePrWatch(s, detail(step.d), step.r ?? [], step.at ?? T0 + (i + 1) * 1000);
    s = out.next;
    return out;
  });
}

describe("checks", () => {
  it("reports only newly failed names, once each", () => {
    const [a, b, c] = reads([{ d: { checks: [check("lint", "failure"), check("test", "pending")] } }, { d: { checks: [check("lint", "failure"), check("test", "failure")] } }, { d: { checks: [check("lint", "failure"), check("test", "failure")] } }]);
    expect(a.changes).toEqual([{ kind: "checks-failed", names: ["lint"], checks: [check("lint", "failure")] }]);
    expect(b.changes).toEqual([{ kind: "checks-failed", names: ["test"], checks: [check("test", "failure")] }]);
    expect(c.changes).toEqual([]);
  });

  it("cancelled and action_required count as failed", () => {
    const [a] = reads([{ d: { checks: [check("deploy", "cancelled"), check("approval", "action_required"), check("ok", "success")] } }]);
    expect(a.changes[0]).toMatchObject({ kind: "checks-failed", names: ["deploy", "approval"] });
  });

  it("a check that passes on a re-run and fails again is reported again", () => {
    const out = reads([{ d: { checks: [check("test", "failure")] } }, { d: { checks: [check("test", "success")] } }, { d: { checks: [check("test", "failure")] } }]);
    expect(out.map(kinds)).toEqual([["checks-failed"], ["checks-passed"], ["checks-failed"]]);
  });

  it("the green gate opens once, on the required checks when any are required", () => {
    const out = reads([
      { d: { checks: [check("required", "success", true), check("optional", "pending")] } },
      { d: { checks: [check("required", "success", true), check("optional", "failure")] } },
      { d: { checks: [check("required", "success", true), check("optional", "success")] } },
    ]);
    expect(out[0].changes).toEqual([{ kind: "checks-passed" }]);
    expect(kinds(out[1])).toEqual(["checks-failed"]);
    expect(out[2].changes).toEqual([]);
  });

  it("with no required checks, every check gates; skipped counts as green", () => {
    const [a, b] = reads([{ d: { checks: [check("a", "success"), check("b", "pending")] } }, { d: { checks: [check("a", "success"), check("b", "skipped")] } }]);
    expect(a.changes).toEqual([]);
    expect(b.changes).toEqual([{ kind: "checks-passed" }]);
  });

  it("a head move resets the check state", () => {
    const out = reads([{ d: { checks: [check("test", "failure")] } }, { d: { headSha: "b2", checks: [check("test", "failure")] } }, { d: { headSha: "b2", checks: [check("test", "success")] } }]);
    expect(out[1].changes).toEqual([{ kind: "head-moved", from: "a1", to: "b2" }, { kind: "checks-failed", names: ["test"], checks: [check("test", "failure")] }]);
    expect(out[2].changes).toEqual([{ kind: "checks-passed" }]);
    expect(out[2].next.headSha).toBe("b2");
  });

  it("no checks for 15 minutes is said once (likely no CI), and isn't fatal", () => {
    const s = initialWatch("a1", T0);
    const first = evaluatePrWatch(s, detail(), [], T0);
    expect(first.changes).toEqual([]);
    const later = evaluatePrWatch(first.next, detail(), [], T0 + NO_CHECKS_AFTER_MS);
    expect(later.changes).toEqual([{ kind: "no-checks" }]);
    expect(evaluatePrWatch(later.next, detail(), [], T0 + 2 * NO_CHECKS_AFTER_MS).changes).toEqual([]);
    expect(later.exhausted).toBe(false);
  });
});

describe("remarks", () => {
  it("only comments past the watermark, plus unseen ids at the boundary timestamp", () => {
    const s = initialWatch("a1", T0);
    const a = evaluatePrWatch(s, detail(), [remark("old", T0 - 5), remark("x", T0 + 10), remark("y", T0 + 10)], T0 + 20);
    expect(a.changes).toEqual([{ kind: "remarks", remarks: [remark("x", T0 + 10), remark("y", T0 + 10)], ignored: [] }]);
    expect(a.next).toMatchObject({ watermark: T0 + 10, boundaryIds: ["x", "y"] });
    // Same timestamp, a new id: GitHub's second-resolution clock puts two comments together.
    const b = evaluatePrWatch(a.next, detail(), [remark("x", T0 + 10), remark("y", T0 + 10), remark("z", T0 + 10)], T0 + 30);
    expect(b.changes).toEqual([{ kind: "remarks", remarks: [remark("z", T0 + 10)], ignored: [] }]);
    expect(b.next.boundaryIds).toEqual(["x", "y", "z"]);
    expect(evaluatePrWatch(b.next, detail(), [remark("x", T0 + 10), remark("z", T0 + 10)], T0 + 40).changes).toEqual([]);
  });

  it("our own bot's comments are never remarks; strangers are listed as ignored", () => {
    const [a] = reads([{ r: [remark("bot", T0 + 1, { bot: true, author: "shipwith[bot]" }), remark("s", T0 + 2, { association: "NONE", author: "stranger" }), remark("c", T0 + 3, { association: "CONTRIBUTOR" }), remark("o", T0 + 4, { association: "OWNER" })] }]);
    expect(a.changes).toEqual([{ kind: "remarks", remarks: [remark("o", T0 + 4, { association: "OWNER" })], ignored: [remark("s", T0 + 2, { association: "NONE", author: "stranger" }), remark("c", T0 + 3, { association: "CONTRIBUTOR" })] }]);
  });

  it("an approval without text still counts; an empty comment doesn't", () => {
    const [a] = reads([{ r: [remark("ap", T0 + 1, { kind: "review", state: "APPROVED", body: "" }), remark("e", T0 + 2, { body: "  " })] }]);
    expect(a.changes).toEqual([{ kind: "remarks", remarks: [remark("ap", T0 + 1, { kind: "review", state: "APPROVED", body: "" })], ignored: [] }]);
  });

  it("at most 10 consecutive comment-only wakes, then the watch is exhausted", () => {
    let s = initialWatch("a1", T0);
    let last = evaluatePrWatch(s, detail(), [], T0);
    for (let i = 1; i <= MAX_COMMENT_WAKES; i++) {
      last = evaluatePrWatch(s, detail(), [remark(`c${i}`, T0 + i)], T0 + i);
      s = last.next;
    }
    expect(last.exhausted).toBe(true);
    expect(last.next.active).toBe(false);
  });

  it("any non-comment change resets the comment-wake count", () => {
    const out = reads([{ r: [remark("a", T0 + 1)] }, { r: [remark("b", T0 + 2)] }, { d: { checks: [check("t", "failure")] } }]);
    expect(out.map((o) => o.next.commentWakes)).toEqual([1, 2, 0]);
  });
});

describe("mergeability", () => {
  it("transitions are reported; GitHub's null (still computing) keeps the last state", () => {
    const out = reads([{ d: { mergeable: true } }, { d: { mergeable: false } }, { d: { mergeable: null } }, { d: { mergeable: false } }, { d: { mergeable: true } }]);
    expect(out.map((o) => o.changes)).toEqual([[], [{ kind: "conflicting", conflicting: true }], [], [], [{ kind: "conflicting", conflicting: false }]]);
    expect(out[2].next.conflicting).toBe(true);
  });
});

describe("ending and pacing", () => {
  it("a closed or merged PR exhausts the watch", () => {
    expect(reads([{ d: { state: "closed" } }])[0].exhausted).toBe(true);
    expect(reads([{ d: { merged: true } }])[0].exhausted).toBe(true);
  });

  it("a rate limit pauses the watch; 8 failed reads end it; a good read clears both", () => {
    let s = initialWatch("a1", T0);
    const paused = watchReadFailed(s, true, T0);
    expect(paused.next.pausedUntil).toBe(T0 + RATE_LIMIT_PAUSE_MS);
    expect(nextWatchTick(paused.next, T0)).toEqual({ at: T0 + RATE_LIMIT_PAUSE_MS, force: true });
    for (let i = 0; i < MAX_FAILED_READS; i++) {
      const r = watchReadFailed(s, false, T0);
      s = r.next;
      expect(r.exhausted).toBe(i === MAX_FAILED_READS - 1);
    }
    const ok = evaluatePrWatch(paused.next, detail(), [], T0 + 1);
    expect(ok.next).toMatchObject({ failedReads: 0, pausedUntil: null });
  });

  it("ticks every 2 minutes and forces a read every 30", () => {
    const s = { ...initialWatch("a1", T0), lastReadAt: T0 };
    expect(nextWatchTick(s, T0 + 1000)).toEqual({ at: T0 + 1000 + WATCH_TICK_MS, force: false });
    expect(nextWatchTick(s, T0 + WATCH_FORCE_MS)).toMatchObject({ force: true });
    expect(nextWatchTick(initialWatch("a1", T0), T0).force).toBe(true);
  });
});
