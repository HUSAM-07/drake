// The head start (apps/server/src/do/bot.ts): while a durable engine spins up, the bot walks the
// same plan through the same memoised steps; the engine then reads those results or waits on the
// step in flight. These tests model that protocol: memo + in-flight sharing + PlanHandoff.
import { describe, expect, it } from "vitest";
import { Harness } from "../src/harness/harness";
import { PlanHandoff, runPlan, type PlanIO, type StepInput, type StepOutput } from "../src/harness/plan";
import { call, MemoryStore, runtime, ScriptedLLM } from "./fixtures";

const models = { main: "main", fast: "fast", review: "review" };

/** The BotAgent's step(): memoised by name, shared while in flight. Counts real executions. */
function sharedSteps(h: Harness, runId: string) {
  const memo = new Map<string, StepOutput>();
  const inflight = new Map<string, Promise<StepOutput>>();
  const runs: string[] = [];
  const step = (name: string, input: StepInput): Promise<StepOutput> => {
    if (memo.has(name)) return Promise.resolve(memo.get(name)!);
    const running = inflight.get(name);
    if (running) return running;
    runs.push(name);
    const p = h.step(runId, input).then((out) => (memo.set(name, out), out)).finally(() => inflight.delete(name));
    inflight.set(name, p);
    return p;
  };
  return { step, runs };
}

const headStartIO = (step: (n: string, i: StepInput) => Promise<StepOutput>): PlanIO => ({
  step: async (name, input) => {
    if (input.kind === "approval") throw new PlanHandoff();
    try {
      return (await step(name, input)) as any;
    } catch {
      throw new PlanHandoff();
    }
  },
  waitForEvent: async () => {
    throw new PlanHandoff();
  },
});

describe("head start", () => {
  it("a handoff stops the plan without finishing the run", async () => {
    const steps: string[] = [];
    const io: PlanIO = {
      step: async (name) => {
        steps.push(name);
        if (name === "context") throw new PlanHandoff();
        return { proceed: true, reason: "" } as any;
      },
      waitForEvent: async () => null,
    };
    expect(await runPlan(io, { maxIterations: 3 })).toEqual({ status: "handoff" });
    expect(steps).toEqual(["gate", "context"]); // no finish-error
  });

  it("the engine and the head start run every step exactly once", async () => {
    const store = new MemoryStore();
    const llm: ScriptedLLM = new ScriptedLLM(() => (llm.calls.length === 1 ? { toolCalls: [call("tool_search", { query: "routines" }, "c1")] } : { content: "Done." }));
    const h = new Harness({ llm, models, store, runtime: runtime(store) });
    const run = store.startRun({ text: "hi" });
    const shared = sharedSteps(h, run.id);
    const engineIO: PlanIO = { step: (n, i) => shared.step(n, i) as any, waitForEvent: async () => null };

    // The head start begins at once; the engine joins a moment later, as Workflows does.
    const head = runPlan(headStartIO(shared.step), { maxIterations: 5 });
    await new Promise((r) => setTimeout(r, 0));
    const engine = await runPlan(engineIO, { maxIterations: 5 });
    await head;

    expect(engine.status).toBe("completed");
    expect(shared.runs).toEqual(["gate", "context", "model-0", "review-0-c1", "tool-0-c1", "model-1", "finish"]);
    expect(llm.calls).toHaveLength(2);
    expect(store.replies).toEqual(["Done."]);
    expect(store.entries.filter((e) => e.kind === "tool_result")).toHaveLength(1);
  });

  it("hands approvals to the engine, which waits for the decision", async () => {
    const store = new MemoryStore();
    const llm: ScriptedLLM = new ScriptedLLM((req) => {
      if (req.model === "review") return { content: '{"verdict":"ask","reason":"writes a file"}' };
      return llm.calls.filter((c: { model: string }) => c.model === "main").length === 1 ? { toolCalls: [call("write_file", { path: "/tmp/a.md", content: "x" }, "w1")] } : { content: "Wrote it." };
    });
    const h = new Harness({ llm, models, store, runtime: runtime(store) });
    const run = store.startRun({ text: "write" });
    const shared = sharedSteps(h, run.id);

    const head = await runPlan(headStartIO(shared.step), { maxIterations: 5 });
    expect(head.status).toBe("handoff");
    expect(store.getRun(run.id).endedAt ?? null).toBeNull(); // the run is still open for the engine

    const engineIO: PlanIO = { step: (n, i) => shared.step(n, i) as any, waitForEvent: async () => ({ decision: "approved" }) };
    expect((await runPlan(engineIO, { maxIterations: 5 })).status).toBe("completed");
    expect(shared.runs.filter((n) => n.startsWith("model-0"))).toHaveLength(1);
    expect(store.replies).toEqual(["Wrote it."]);
  });

  it("an error in the head start hands over instead of failing the run", async () => {
    const store = new MemoryStore();
    let fail = true;
    const llm: ScriptedLLM = new ScriptedLLM(() => {
      if (fail) {
        fail = false;
        throw new Error("upstream 502");
      }
      return { content: "Recovered." };
    });
    const h = new Harness({ llm, models, store, runtime: runtime(store) });
    const run = store.startRun({ text: "hi" });
    const shared = sharedSteps(h, run.id);
    expect((await runPlan(headStartIO(shared.step), { maxIterations: 3 })).status).toBe("handoff");
    expect(store.getRun(run.id).status).not.toBe("failed");
    // The engine retries the step (as Workflows does) and the run completes.
    const engineIO: PlanIO = { step: (n, i) => shared.step(n, i) as any, waitForEvent: async () => null };
    expect((await runPlan(engineIO, { maxIterations: 3 })).status).toBe("completed");
    expect(store.replies).toEqual(["Recovered."]);
  });
});
