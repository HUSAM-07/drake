// Temporal run engine. Workers can't speak Temporal's gRPC directly, so the Temporal
// worker (apps/temporal, deployed on Cloudflare Containers or anywhere) exposes a small
// authenticated HTTP bridge. The workflow's activities call back into /internal/step.
import type { Env } from "../env";
import type { RunEngine } from "./index";

export function temporalEngine(env: Env): RunEngine {
  const base = (env.TEMPORAL_BRIDGE_URL ?? "").replace(/\/$/, "");
  const call = async (path: string, body: unknown) => {
    if (!base) throw new Error("TEMPORAL_BRIDGE_URL is not configured");
    const res = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${env.TEMPORAL_BRIDGE_TOKEN ?? env.INTERNAL_SECRET ?? ""}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`temporal bridge ${path} → ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return res.json<any>();
  };
  return {
    name: "temporal",
    async start(p) {
      await call("/runs", p);
    },
    async signal(runId, type, payload) {
      await call(`/runs/${encodeURIComponent(runId)}/signal`, { type, payload });
    },
    async cancel(runId) {
      await call(`/runs/${encodeURIComponent(runId)}/cancel`, {});
    },
    async status(runId) {
      const r = await call(`/runs/${encodeURIComponent(runId)}/status`, {});
      return String(r.status ?? "unknown");
    },
  };
}
