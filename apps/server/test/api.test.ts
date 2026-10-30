// The public REST surface the web app and CLI depend on: sign-up/login, tokens, and the shapes of
// /api/providers and /api/keys/* that P1's connections must keep answering.
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { call, signUp } from "./client";
import { json, useFakeFetch } from "./fakeFetch";

const net = useFakeFetch();

describe("health and CORS", () => {
  it("reports the shipwith name and engine", async () => {
    const r = await call("GET", "/api/health");
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, name: "shipwith", engine: "workflows", llm: "byok" });
  });

  it("answers CORS only for shipwith's own pages", async () => {
    const ok = await call("OPTIONS", "/api/health", { headers: { origin: "https://app.shipwith.si", "access-control-request-method": "GET" } });
    expect(ok.headers.get("access-control-allow-origin")).toBe("https://app.shipwith.si");
    const local = await call("OPTIONS", "/api/health", { headers: { origin: "http://localhost:5173", "access-control-request-method": "GET" } });
    expect(local.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    const evil = await call("OPTIONS", "/api/health", { headers: { origin: "https://shipwith.si.evil.example", "access-control-request-method": "GET" } });
    expect(evil.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("auth", () => {
  it("refuses the API without a valid token", async () => {
    expect((await call("GET", "/api/me")).status).toBe(401);
    expect((await call("GET", "/api/me", { token: "not-a-token" })).json).toEqual({ error: "unauthorized" });
  });

  it("validates sign-up input", async () => {
    expect((await call("POST", "/api/auth/signup", { body: { email: "nope", password: "correct horse battery" } })).json.error).toBe("invalid_email");
    expect((await call("POST", "/api/auth/signup", { body: { email: "short@shipwith.test", password: "short" } })).json.error).toBe("password_too_short");
  });

  it("signs up once per email, with a Primary bot", async () => {
    const u = await signUp("Ada");
    expect(u.token).toBeTruthy();
    expect(u.account).toMatchObject({ email: u.email, name: "Ada" });
    expect((await call("POST", "/api/auth/signup", { body: { email: u.email, password: "another long one" } })).status).toBe(409);
    const bots = (await u.api("GET", "/api/bots")).json;
    expect(bots).toHaveLength(1);
    expect(bots[0]).toMatchObject({ handle: "primary", name: "Primary" });
  });

  it("logs in with the password, never with a wrong one", async () => {
    const u = await signUp();
    expect((await call("POST", "/api/auth/login", { body: { email: u.email, password: "wrong" } })).status).toBe(401);
    const r = await call("POST", "/api/auth/login", { body: { email: u.email, password: "correct horse battery", kind: "cli" } });
    expect(r.status).toBe(200);
    expect((await call("GET", "/api/me", { token: r.json.token })).json.email).toBe(u.email);
  });

  it("/api/me keeps the shape the web app reads", async () => {
    const u = await signUp();
    const me = (await u.api("GET", "/api/me")).json;
    expect(Object.keys(me).sort()).toEqual(["email", "id", "name", "openrouter", "plan", "providers", "settings"]);
    expect(me.openrouter).toEqual({ connected: false, last4: null });
  });

  it("lists tokens by id (never the token) and revokes them", async () => {
    const u = await signUp();
    const made = (await u.api("POST", "/api/tokens", { label: "ci" })).json.token as string;
    const listed = (await u.api("GET", "/api/tokens")).json as { id: string; label: string; kind: string }[];
    const mine = listed.find((t) => t.label === "ci")!;
    expect(mine.kind).toBe("api");
    expect(JSON.stringify(listed)).not.toContain(made);
    expect((await call("GET", "/api/me", { token: made })).status).toBe(200);
    expect((await u.api("DELETE", `/api/tokens/${mine.id}`)).status).toBe(200);
    expect((await call("GET", "/api/me", { token: made })).status).toBe(401);
  });

  it("logout revokes the session token", async () => {
    const u = await signUp();
    expect((await u.api("POST", "/api/auth/logout")).status).toBe(200);
    expect((await u.api("GET", "/api/me")).status).toBe(401);
  });

  it("stores only a hash of each token", async () => {
    const u = await signUp();
    const rows = await env.DB.prepare(`SELECT * FROM tokens WHERE account_id = ?`).bind(u.account.id).all();
    expect(rows.results.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows.results)).not.toContain(u.token);
  });
});

describe("/api/providers", () => {
  it("reports every provider, all unconnected on a new account", async () => {
    const u = await signUp();
    const p = (await u.api("GET", "/api/providers")).json;
    expect(p).toEqual({
      openrouter: { connected: false, sharedKey: false, last4: null },
      anthropic: { connected: false, last4: null },
      openai: { connected: false, last4: null },
      xai: { connected: false, last4: null },
      litellm: { connected: false, last4: null, host: null },
      "claude-code": { connected: false, runner: null, account: null, update: false },
    });
  });

  it("needs a key before listing a provider's models", async () => {
    const u = await signUp();
    expect((await u.api("GET", "/api/providers/openai/models")).json).toEqual({ error: "not_connected" });
    expect((await u.api("GET", "/api/providers/openrouter/models")).status).toBe(404);
    expect((await u.api("GET", "/api/providers/bard/models")).status).toBe(404);
  });
});

describe("/api/keys", () => {
  it("checks an Anthropic key against its model list before saving it", async () => {
    net.on("https://anthropic.test/v1/models", (req) =>
      req.headers.get("x-api-key") === "sk-ant-good-1234" ? json(200, { data: [{ id: "claude-sonnet-5-5" }, { id: "claude-haiku-5-5" }] }) : json(401, { error: "invalid x-api-key" }),
    );
    const u = await signUp();
    const bad = await u.api("PUT", "/api/keys/anthropic", { key: "sk-ant-wrong" });
    expect(bad.status).toBe(400);
    expect(bad.json.error).toBe("invalid_key");
    const good = await u.api("PUT", "/api/keys/anthropic", { key: "sk-ant-good-1234" });
    expect(good.json).toEqual({ connected: true, last4: "1234", models: 2 });
    expect((await u.api("GET", "/api/providers")).json.anthropic).toEqual({ connected: true, last4: "1234" });
    expect((await u.api("GET", "/api/providers/anthropic/models")).json).toEqual({ models: ["claude-haiku-5-5", "claude-sonnet-5-5"] });
    expect((await u.api("DELETE", "/api/keys/anthropic")).json).toEqual({ ok: true });
    expect((await u.api("GET", "/api/providers")).json.anthropic.connected).toBe(false);
  });

  it("keeps only OpenAI's chat models", async () => {
    net.on("https://openai.test/v1/models", () => json(200, { data: ["gpt-5.6-terra", "text-embedding-4", "gpt-5.6-realtime", "o5-mini", "dall-e-4"].map((id) => ({ id })) }));
    const u = await signUp();
    expect((await u.api("PUT", "/api/keys/openai", { key: "sk-openai-9999" })).json.models).toBe(2);
    expect((await u.api("GET", "/api/providers/openai/models")).json.models).toEqual(["gpt-5.6-terra", "o5-mini"]);
  });

  it("says when a provider can't be reached", async () => {
    net.on("https://xai.test/v1/models", () => json(503, {}));
    const u = await signUp();
    const r = await u.api("PUT", "/api/keys/xai", { key: "xai-key" });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe("provider_unavailable");
  });

  it("refuses LiteLLM proxies that aren't public https", async () => {
    const u = await signUp();
    expect((await u.api("PUT", "/api/keys/litellm", { key: "k" })).json.error).toBe("missing_base_url");
    expect((await u.api("PUT", "/api/keys/litellm", { key: "k", baseUrl: "http://llm.acme.dev" })).json.error).toBe("bad_base_url");
    expect((await u.api("PUT", "/api/keys/litellm", { key: "k", baseUrl: "https://10.0.0.8" })).json.error).toBe("bad_base_url");
    expect(net.calls).toHaveLength(0);
  });

  it("connects a LiteLLM proxy and reports its host", async () => {
    net.on("https://llm.acme.dev/v1/models", () => json(200, { data: [{ id: "team-claude" }] }));
    const u = await signUp();
    expect((await u.api("PUT", "/api/keys/litellm", { key: "sk-litellm-0001", baseUrl: "https://llm.acme.dev/" })).json).toEqual({ connected: true, last4: "0001", host: "llm.acme.dev", models: 1 });
    expect((await u.api("GET", "/api/me")).json.providers.litellm).toEqual({ connected: true, last4: "0001", host: "llm.acme.dev" });
  });

  it("missing or unknown keys are refused", async () => {
    const u = await signUp();
    expect((await u.api("PUT", "/api/keys/anthropic", {})).json.error).toBe("missing_key");
    expect((await u.api("PUT", "/api/keys/bard", { key: "x" })).status).toBe(404);
  });

  it("an OpenRouter key: pasted, shown by last4 and usage, removed", async () => {
    net.on("https://openrouter.test/api/v1/key", (req) =>
      req.headers.get("authorization") === "Bearer sk-or-v1-good-4321" ? json(200, { data: { label: "laptop", usage: 1.5, limit: 10 } }) : json(401, {}),
    );
    const u = await signUp();
    expect((await u.api("PUT", "/api/keys/openrouter", { key: "sk-or-v1-bad" })).json.error).toBe("invalid_openrouter_key");
    expect((await u.api("PUT", "/api/keys/openrouter", { key: "sk-or-v1-good-4321" })).json).toEqual({ connected: true, last4: "4321", label: "laptop", source: "paste" });
    const st = (await u.api("GET", "/api/keys/openrouter")).json;
    expect(st).toMatchObject({ connected: true, sharedKey: false, last4: "4321", valid: true, usage: 1.5, limit: 10 });
    expect(JSON.stringify(st)).not.toContain("sk-or-v1-good");
    expect((await u.api("GET", "/api/me")).json.openrouter).toEqual({ connected: true, last4: "4321" });
    expect((await u.api("DELETE", "/api/keys/openrouter")).status).toBe(200);
    expect((await u.api("GET", "/api/keys/openrouter")).json.connected).toBe(false);
  });

  it("trades an OpenRouter OAuth code for the user's key", async () => {
    net.on("https://openrouter.test/api/v1/auth/keys", async (req) => {
      const b = (await req.json()) as { code: string; code_challenge_method: string };
      return b.code === "good-code" && b.code_challenge_method === "S256" ? json(200, { key: "sk-or-v1-oauth-9876" }) : json(403, { error: { message: "bad code" } });
    }, "POST");
    net.on("https://openrouter.test/api/v1/key", () => json(200, { data: { label: null } }));
    const u = await signUp();
    const bad = await u.api("POST", "/api/keys/openrouter/exchange", { code: "nope", verifier: "v".repeat(43) });
    expect(bad.json).toEqual({ error: "openrouter_exchange_failed", detail: "bad code" });
    expect((await u.api("POST", "/api/keys/openrouter/exchange", { code: "good-code", verifier: "v".repeat(43) })).json).toEqual({ connected: true, last4: "9876", label: null, source: "oauth" });
  });
});
