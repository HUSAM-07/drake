// A fake shipwith server at the fetch boundary, MSW-style: tests declare handlers by method and
// path (":param" segments), the app's real REST client (lib/api.ts) calls them, and every request
// is recorded. Anything unhandled answers 599 and is listed in `unhandled`, so a test can't pass
// by accident on a request nobody planned for. Works in Node (unit) and Chromium (browser).
import { vi } from "vitest";

export interface FakeRequest {
  method: string;
  /** Path for same-origin calls, the full URL for others. */
  path: string;
  query: URLSearchParams;
  params: Record<string, string>;
  body: unknown;
}

type Handler = (req: FakeRequest) => unknown;
/** A route takes a handler, or the JSON body to always answer with. */
type Add = { (pattern: string, handler: Handler): FakeApi; (pattern: string, body: unknown): FakeApi };

/** A non-200 answer: `reply(409, { error: "not_connected" })`. */
export const reply = (status: number, body?: unknown) => ({ __reply: true, status, body });

const ORIGIN = "http://shipwith.test";

function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split("/");
  const b = path.split("/");
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(":")) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

export function fakeApi(): FakeApi {
  const routes: { method: string; pattern: string; handler: Handler }[] = [];
  const requests: FakeRequest[] = [];
  const unhandled: string[] = [];
  const waiters: { method: string; pattern: string; resolve: (r: FakeRequest) => void }[] = [];
  const add =
    (method: string): Add =>
    (pattern: string, handler: unknown) => {
      routes.unshift({ method, pattern, handler: typeof handler === "function" ? (handler as Handler) : () => handler });
      return api;
    };

  async function handle(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, ORIGIN);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const path = url.origin === ORIGIN || url.origin === globalThis.location?.origin ? url.pathname : `${url.origin}${url.pathname}`;
    const text = typeof init?.body === "string" ? init.body : null;
    const req: FakeRequest = { method, path, query: url.searchParams, params: {}, body: text ? JSON.parse(text) : undefined };
    requests.push(req);
    for (const r of routes) {
      const params = r.method === method ? match(r.pattern, path) : null;
      if (!params) continue;
      req.params = params;
      const out = (await r.handler(req)) as { __reply?: true; status: number; body?: unknown } | undefined;
      for (let i = waiters.length - 1; i >= 0; i--) if (waiters[i].method === method && match(waiters[i].pattern, path)) waiters.splice(i, 1)[0].resolve(req);
      const [status, body] = out && typeof out === "object" && "__reply" in out ? [out.status, out.body] : [200, out];
      return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }
    unhandled.push(`${method} ${path}`);
    return new Response(JSON.stringify({ error: "unhandled_in_fake_api", detail: `${method} ${path}` }), { status: 599 });
  }

  const api: FakeApi = {
    get: add("GET"),
    post: add("POST"),
    put: add("PUT"),
    patch: add("PATCH"),
    delete: add("DELETE"),
    requests,
    unhandled,
    next(method: string, pattern: string): Promise<FakeRequest> {
      return new Promise((resolve) => waiters.push({ method, pattern, resolve }));
    },
    install() {
      vi.spyOn(globalThis, "fetch").mockImplementation(handle);
      return api;
    },
  };
  return api;
}

export interface FakeApi {
  get: Add;
  post: Add;
  put: Add;
  patch: Add;
  delete: Add;
  requests: FakeRequest[];
  /** Requests no handler matched ("METHOD path"); they were answered 599. */
  unhandled: string[];
  /** Resolves on the next handled request to `method pattern` (await it instead of sleeping). */
  next(method: string, pattern: string): Promise<FakeRequest>;
  /** Routes globalThis.fetch here until the test's mocks are restored. */
  install(): FakeApi;
}
