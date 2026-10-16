import type { Env } from "../env";
import { temporalEngine } from "./temporal";
import { workflowsEngine, type AgentRunParams } from "./workflows";

/** Durable execution backend for agent runs. Both engines execute the same core plan. */
export interface RunEngine {
  name: "workflows" | "temporal" | "inline";
  start(params: AgentRunParams): Promise<void>;
  signal(runId: string, type: string, payload: unknown): Promise<void>;
  cancel(runId: string): Promise<void>;
  status(runId: string): Promise<string>;
}

const inline: RunEngine = {
  name: "inline",
  async start() {},
  async signal() {},
  async cancel() {},
  async status() {
    return "unknown";
  },
};

export function makeEngine(env: Env): RunEngine {
  switch (env.RUN_ENGINE) {
    case "temporal":
      return temporalEngine(env);
    case "inline":
      return inline;
    default:
      return workflowsEngine(env);
  }
}
