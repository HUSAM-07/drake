// Cloudflare Workflows run engine: one workflow instance per run. Every plan step is a
// `step.do` that calls BotAgent.step() over DO RPC (memoised there too); approvals are
// `step.waitForEvent`. Instances survive deploys and isolate restarts.
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { runPlan, type PlanIO, type StepInput, type StepOutput } from "@shipwith/core";
import type { Env } from "../env";
import type { RunEngine } from "./index";

export interface AgentRunParams {
  runId: string;
  botId: string;
  accountId: string;
}

export class AgentRunWorkflow extends WorkflowEntrypoint<Env, AgentRunParams> {
  async run(event: Readonly<WorkflowEvent<AgentRunParams>>, step: WorkflowStep): Promise<{ status: string }> {
    const { runId, botId } = event.payload;
    const bot = this.env.BOT.get(this.env.BOT.idFromName(botId));
    const io: PlanIO = {
      step: async <T extends StepOutput>(name: string, input: StepInput): Promise<T> => {
        const out = await step.do(
          name,
          { retries: { limit: 3, delay: "3 seconds", backoff: "exponential" }, timeout: "15 minutes" },
          async () => JSON.stringify(await bot.step(runId, name, input)),
        );
        return JSON.parse(out) as T;
      },
      waitForEvent: async (name: string, timeoutMs: number) => {
        try {
          const ev = await step.waitForEvent<{ decision: "approved" | "rejected" }>(name, { type: name, timeout: Math.max(1000, timeoutMs) });
          return ev.payload;
        } catch {
          return null; // timed out
        }
      },
    };
    return runPlan(io, { maxIterations: Number(this.env.MAX_ITERATIONS) || 24 });
  }
}

export function workflowsEngine(env: Env): RunEngine {
  return {
    name: "workflows",
    async start(p) {
      await env.RUN_WORKFLOW.create({ id: p.runId, params: p });
    },
    async signal(runId, type, payload) {
      const inst = await env.RUN_WORKFLOW.get(runId);
      await inst.sendEvent({ type, payload });
    },
    async cancel(runId) {
      const inst = await env.RUN_WORKFLOW.get(runId);
      await inst.terminate();
    },
    async status(runId) {
      const inst = await env.RUN_WORKFLOW.get(runId);
      const s = await inst.status();
      return s.status;
    },
  };
}
