// Talks to the worker the way the web app and CLI do: JSON over SELF.fetch with a bearer token.
import { SELF } from "cloudflare:test";

export const BASE = "http://localhost:8787";

export interface Reply<T = any> {
  status: number;
  json: T;
  headers: Headers;
}

export async function call<T = any>(method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<Reply<T>> {
  const res = await SELF.fetch(`${BASE}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...opts.headers },
    body: opts.body === undefined ? undefined : typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let json: any = text;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, headers: res.headers };
}

let n = 0;

/** A fresh account (unique email per call) and a client bound to its token. */
export async function signUp(name = "Tester") {
  const email = `t${Date.now()}-${n++}@shipwith.test`;
  const r = await call("POST", "/api/auth/signup", { body: { email, password: "correct horse battery", name, timezone: "UTC" } });
  if (r.status !== 200) throw new Error(`signup failed: ${r.status} ${JSON.stringify(r.json)}`);
  const token: string = r.json.token;
  return {
    email,
    token,
    account: r.json.account as { id: string; email: string; name: string },
    api: <T = any>(method: string, path: string, body?: unknown) => call<T>(method, path, { token, body }),
  };
}
