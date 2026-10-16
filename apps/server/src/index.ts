// Drake app server — the single Cloudflare Worker every surface talks to.
import { app } from "./api";
import type { Env } from "./env";

export { BotAgent } from "./do/bot";
export { AccountHub } from "./do/hub";
export { Computer } from "./do/computer";
export { AgentRunWorkflow } from "./engine/workflows";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/hooks/") || url.pathname.startsWith("/internal/")) {
      return app.fetch(request, env, ctx);
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Drake API server. Build the web app (pnpm --filter @drake/web build) to serve the UI.", { status: 200 });
  },
} satisfies ExportedHandler<Env>;
