// Front Worker for the Temporal engine container. A single Durable Object owns the
// container (Temporal + shipwith worker + bridge) and proxies bridge requests to it.
import { DurableObject } from "cloudflare:workers";

interface Env {
  TEMPORAL: DurableObjectNamespace<TemporalEngine>;
  SHIPWITH_URL: string;
  INTERNAL_SECRET: string;
  BRIDGE_TOKEN?: string;
  TEMPORAL_ADDRESS?: string;
  TEMPORAL_NAMESPACE: string;
  TEMPORAL_API_KEY?: string;
  RUN_EMBEDDED_TEMPORAL: string;
}

export class TemporalEngine extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const c = this.ctx.container;
    if (!c) return new Response("container not configured", { status: 500 });
    if (!c.running) {
      c.start({
        enableInternet: true,
        env: {
          SHIPWITH_URL: this.env.SHIPWITH_URL,
          INTERNAL_SECRET: this.env.INTERNAL_SECRET,
          BRIDGE_TOKEN: this.env.BRIDGE_TOKEN ?? this.env.INTERNAL_SECRET,
          TEMPORAL_NAMESPACE: this.env.TEMPORAL_NAMESPACE,
          RUN_EMBEDDED_TEMPORAL: this.env.RUN_EMBEDDED_TEMPORAL,
          ...(this.env.TEMPORAL_ADDRESS ? { TEMPORAL_ADDRESS: this.env.TEMPORAL_ADDRESS } : {}),
          ...(this.env.TEMPORAL_API_KEY ? { TEMPORAL_API_KEY: this.env.TEMPORAL_API_KEY } : {}),
        },
      });
    }
    // Always-on engine: never let the platform idle it out while runs may be waiting.
    await c.setInactivityTimeout(24 * 3600_000).catch(() => {});
    const port = c.getTcpPort(8080);
    for (let i = 0; i < 30; i++) {
      try {
        return await port.fetch(new Request(`http://container${new URL(request.url).pathname}`, request));
      } catch {
        await new Promise((r) => setTimeout(r, 1000)); // still booting
      }
    }
    return new Response("temporal engine is starting, retry shortly", { status: 503 });
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return env.TEMPORAL.get(env.TEMPORAL.idFromName("engine")).fetch(request);
  },
};
