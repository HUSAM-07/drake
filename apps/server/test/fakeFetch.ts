// The network boundary: every outbound fetch the worker makes (OpenRouter, Anthropic, GitHub…)
// lands here instead of the internet. Unrouted calls fail loudly, so a test can never reach a real
// vendor by accident. SELF.fetch and Durable Object stubs don't go through globalThis.fetch.
import { afterEach, beforeEach, vi } from "vitest";

type Handler = (req: Request) => Response | Promise<Response>;

export interface FakeFetch {
  /** Answer requests whose URL starts with `prefix` (and whose method matches, if given). */
  on(prefix: string, handler: Handler, method?: string): void;
  /** Every outbound request, in order. */
  calls: Request[];
}

export function useFakeFetch(): FakeFetch {
  const routes: { prefix: string; method?: string; handler: Handler }[] = [];
  const calls: Request[] = [];
  beforeEach(() => {
    routes.length = 0;
    calls.length = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const req = new Request(input, init);
      calls.push(req.clone());
      const route = routes.find((r) => req.url.startsWith(r.prefix) && (!r.method || r.method === req.method));
      if (!route) throw new Error(`unexpected outbound fetch: ${req.method} ${req.url}`);
      return route.handler(req);
    });
  });
  afterEach(() => vi.restoreAllMocks());
  return { on: (prefix, handler, method) => void routes.push({ prefix, handler, method }), calls };
}

export const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
