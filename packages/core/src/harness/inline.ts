// In-process engine: runs the same plan without a durable backend. Used by tests and
// as a fallback. Steps are still memoised so a re-run of the same runId is idempotent.
import { runPlan, type PlanIO, type StepInput, type StepOutput } from "./plan";

export interface InlineEngineOptions {
  maxIterations: number;
  execute: (name: string, input: StepInput) => Promise<StepOutput>;
  memo?: Map<string, StepOutput>;
  waiters?: Map<string, (v: { decision: "approved" | "rejected" }) => void>;
}

export function inlineIO(opts: InlineEngineOptions): PlanIO {
  const memo = opts.memo ?? new Map<string, StepOutput>();
  const waiters = opts.waiters ?? new Map();
  return {
    async step<T extends StepOutput>(name: string, input: StepInput): Promise<T> {
      if (memo.has(name)) return memo.get(name) as T;
      const out = await opts.execute(name, input);
      memo.set(name, out);
      return out as T;
    },
    waitForEvent(name: string, timeoutMs: number) {
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          waiters.delete(name);
          resolve(null);
        }, timeoutMs);
        waiters.set(name, (v: { decision: "approved" | "rejected" }) => {
          clearTimeout(timer);
          waiters.delete(name);
          resolve(v);
        });
      });
    },
  };
}

export function runInline(opts: InlineEngineOptions) {
  return runPlan(inlineIO(opts), { maxIterations: opts.maxIterations });
}
