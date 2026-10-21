// Temporal workflow for one shipwith run. Runs the same core plan as the Cloudflare
// Workflows engine; every step is an activity that calls the app server's BotAgent.
import { condition, defineQuery, defineSignal, proxyActivities, setHandler } from "@temporalio/workflow";
import { runPlan, type PlanIO, type StepInput, type StepOutput } from "@shipwith/core";
import type * as activities from "./activities";

export interface AgentRunInput {
  runId: string;
  botId: string;
  accountId: string;
  maxIterations?: number;
}

export const approvalSignal = defineSignal<[{ type: string; payload: { decision: "approved" | "rejected" } }]>("approval");
export const progressQuery = defineQuery<{ steps: string[] }>("progress");

const { step } = proxyActivities<typeof activities>({
  startToCloseTimeout: "15 minutes",
  retry: { maximumAttempts: 4, initialInterval: "3 seconds", backoffCoefficient: 2 },
});

export async function agentRun(input: AgentRunInput): Promise<{ status: string }> {
  const events = new Map<string, { decision: "approved" | "rejected" }>();
  const steps: string[] = [];
  setHandler(approvalSignal, ({ type, payload }) => {
    events.set(type, payload);
  });
  setHandler(progressQuery, () => ({ steps }));

  const io: PlanIO = {
    async step<T extends StepOutput>(name: string, stepInput: StepInput): Promise<T> {
      steps.push(name);
      return (await step({ botId: input.botId, runId: input.runId, name, input: stepInput })) as T;
    },
    async waitForEvent(name: string, timeoutMs: number) {
      const got = await condition(() => events.has(name), Math.max(1000, timeoutMs));
      return got ? events.get(name)! : null;
    },
  };
  return runPlan(io, { maxIterations: input.maxIterations ?? 24 });
}
