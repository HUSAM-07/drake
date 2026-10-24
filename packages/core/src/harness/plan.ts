// The durable run plan, written once and executed by every engine
// (Cloudflare Workflows, Temporal, or inline for tests/local).
//
// Rules for engine compatibility (Temporal determinism, Workflows replay):
//  - all side effects happen inside io.step(); the plan itself is pure control flow
//  - step names are derived only from previous step results
import type { ApprovalStatus } from "../types";

export type ToolDecision = "allow" | "deny" | "approved" | "rejected" | "expired";

export type StepInput =
  | { kind: "gate" }
  | { kind: "context" }
  | { kind: "model"; iteration: number; last: boolean }
  | { kind: "review"; iteration: number; callId: string }
  | { kind: "approval"; approvalId: string; mode: "check" | "expire" }
  | { kind: "tool"; iteration: number; callId: string; decision: ToolDecision; reason?: string }
  | { kind: "finish"; status: "completed" | "skipped" | "failed" | "cancelled"; error?: string; limitHit?: boolean };

export interface GateOutput {
  proceed: boolean;
  reason: string;
}
export interface ContextOutput {
  compacted: boolean;
}
export interface ModelOutput {
  toolCalls: { id: string; name: string }[];
  cancelled?: boolean;
}
export interface ReviewOutput {
  verdict: "allow" | "ask" | "deny";
  reason: string;
  approvalId?: string;
  timeoutMs?: number;
}
export interface ApprovalOutput {
  status: ApprovalStatus;
}
export interface ToolOutput {
  ok: boolean;
}
export interface FinishOutput {
  status: string;
}

export type StepOutput = GateOutput | ContextOutput | ModelOutput | ReviewOutput | ApprovalOutput | ToolOutput | FinishOutput;

export interface PlanIO {
  /** Durable, memoised step. Must be idempotent by name. */
  step<T extends StepOutput>(name: string, input: StepInput): Promise<T>;
  /** Durable wait for an external event; resolves null on timeout. */
  waitForEvent(name: string, timeoutMs: number): Promise<{ decision: "approved" | "rejected" } | null>;
}

export interface PlanOptions {
  maxIterations: number;
}

/**
 * Thrown by a PlanIO to stop walking the plan without finishing the run: another executor (the
 * durable engine) carries on from the same memoised steps. runPlan returns { status: "handoff" }.
 */
export class PlanHandoff extends Error {
  constructor() {
    super("handoff");
    this.name = "PlanHandoff";
  }
}

export function approvalEventName(approvalId: string): string {
  return `approval-${approvalId}`;
}

export async function runPlan(io: PlanIO, opts: PlanOptions): Promise<{ status: string }> {
  try {
    const gate = await io.step<GateOutput>("gate", { kind: "gate" });
    if (!gate.proceed) {
      await io.step<FinishOutput>("finish", { kind: "finish", status: "skipped", error: gate.reason });
      return { status: "skipped" };
    }
    await io.step<ContextOutput>("context", { kind: "context" });

    let limitHit = true;
    for (let i = 0; i < opts.maxIterations; i++) {
      const model = await io.step<ModelOutput>(`model-${i}`, {
        kind: "model",
        iteration: i,
        last: i === opts.maxIterations - 1,
      });
      if (model.cancelled) {
        await io.step<FinishOutput>("finish", { kind: "finish", status: "cancelled" });
        return { status: "cancelled" };
      }
      if (model.toolCalls.length === 0) {
        limitHit = false;
        break;
      }
      for (const call of model.toolCalls) {
        const review = await io.step<ReviewOutput>(`review-${i}-${call.id}`, { kind: "review", iteration: i, callId: call.id });
        let decision: ToolDecision = review.verdict === "allow" ? "allow" : "deny";
        if (review.verdict === "ask" && review.approvalId) {
          decision = await awaitApproval(io, review.approvalId, review.timeoutMs ?? 600_000);
        }
        await io.step<ToolOutput>(`tool-${i}-${call.id}`, {
          kind: "tool",
          iteration: i,
          callId: call.id,
          decision,
          reason: review.reason,
        });
      }
    }
    await io.step<FinishOutput>("finish", { kind: "finish", status: "completed", limitHit });
    return { status: "completed" };
  } catch (err) {
    if (err instanceof PlanHandoff) return { status: "handoff" };
    const message = (err as Error)?.message ?? String(err);
    try {
      await io.step<FinishOutput>("finish-error", { kind: "finish", status: "failed", error: message.slice(0, 2000) });
    } catch {
      // the host will mark the run failed on its own
    }
    return { status: "failed" };
  }
}

async function awaitApproval(io: PlanIO, approvalId: string, timeoutMs: number): Promise<ToolDecision> {
  const current = await io.step<ApprovalOutput>(`approval-check-${approvalId}`, { kind: "approval", approvalId, mode: "check" });
  if (current.status === "approved") return "approved";
  if (current.status === "rejected") return "rejected";
  if (current.status === "expired") return "expired";
  const ev = await io.waitForEvent(approvalEventName(approvalId), timeoutMs);
  if (ev) return ev.decision;
  const final = await io.step<ApprovalOutput>(`approval-expire-${approvalId}`, { kind: "approval", approvalId, mode: "expire" });
  return final.status === "approved" ? "approved" : final.status === "rejected" ? "rejected" : "expired";
}
