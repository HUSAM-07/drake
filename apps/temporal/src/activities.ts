// Activities: each plan step executes on the app server (BotAgent Durable Object), which
// owns all state. BotAgent memoises steps by (runId, name), so Temporal retries are safe.
import type { StepInput, StepOutput } from "@shipwith/core";
import { ApplicationFailure } from "@temporalio/activity";

export async function step(args: { botId: string; runId: string; name: string; input: StepInput }): Promise<StepOutput> {
  const base = (process.env.SHIPWITH_URL ?? process.env.DRAKE_URL ?? "http://127.0.0.1:8787").replace(/\/$/, "");
  const res = await fetch(`${base}/internal/step`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-shipwith-internal": process.env.INTERNAL_SECRET ?? "" },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (res.status === 403) throw ApplicationFailure.nonRetryable(`app server rejected the internal secret`);
  if (!res.ok) throw new Error(`step ${args.name} failed: ${res.status} ${text.slice(0, 500)}`);
  return JSON.parse(text) as StepOutput;
}
