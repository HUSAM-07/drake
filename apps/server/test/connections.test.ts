// Connections (01-runtimes.md §3, 06-testing.md §4): validated and encrypted on create, listed
// without secrets, bound to their row by AAD, not deletable while a role uses them, migrated from
// the old `connectors` rows exactly once, and behind the /api/keys/* adapters. Vendors are faked
// at fetch.
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { decryptJson } from "../src/crypto";
import { putConnector } from "../src/connectors/store";
import { legacyConnectionId, listConnections, migrateLegacy, readConfig } from "../src/connections/store";
import { call, signUp } from "./client";
import { json, useFakeFetch } from "./fakeFetch";

const net = useFakeFetch();
const PROXY = "https://llm.acme.test";

/** A vendor that lists two chat models for `key` and rejects anything else. */
function vendor(prefix: string, key: string, ids = ["team-claude", "team-fast"]) {
  net.on(`${prefix}/models`, (req) => ((req.headers.get("authorization") ?? req.headers.get("x-api-key") ?? "").endsWith(key) ? json(200, { data: ids.map((id) => ({ id })) }) : json(401, { error: { message: "Incorrect API key provided" } })));
}

const create = (u: Awaited<ReturnType<typeof signUp>>, body: Record<string, unknown>) => u.api("POST", "/api/connections", body);

describe("connections", () => {
  it("validates a key by listing models, encrypts it under the row's AAD, and lists it without secrets", async () => {
    vendor(`${PROXY}/v1`, "sk-team-0001");
    const u = await signUp();
    const bad = await create(u, { driver: "openai-compatible", flavor: "custom", config: { apiKey: "sk-wrong", baseUrl: PROXY } });
    expect(bad).toMatchObject({ status: 400, json: { error: "invalid_key" } });

    const made = await create(u, { driver: "openai-compatible", flavor: "custom", label: "Team proxy", color: "violet", config: { apiKey: "sk-team-0001", baseUrl: PROXY } });
    expect(made.status).toBe(201);
    const con = made.json.connection;
    expect(con).toMatchObject({ driverId: "openai-compatible:custom", family: "api", supported: true, label: "Team proxy", host: "any", public: { last4: "0001", host: "llm.acme.test" }, status: { auth: "authenticated", models: 2 } });
    expect(con.id).toMatch(/^con_[0-9a-hjkmnp-tv-z]{10}$/);

    const row = await env.DB.prepare(`SELECT * FROM connections WHERE id = ?`).bind(con.id).first<any>();
    expect(row.config_enc).not.toContain("sk-team");
    expect(await readConfig(env, row)).toEqual({ apiKey: "sk-team-0001", baseUrl: PROXY });
    // Bound to its row: the same ciphertext doesn't open as another connection's.
    await expect(decryptJson(env.ENCRYPTION_KEY, row.config_enc, "connection:con_0000000000")).rejects.toThrow();

    const listed = await u.api("GET", "/api/connections");
    expect(listed.json.connections.map((c: any) => c.id)).toContain(con.id);
    expect(JSON.stringify(listed.json)).not.toContain("sk-team-0001");
  });

  it("refuses unknown drivers, bad colours, private proxy URLs, and keys for agents", async () => {
    const u = await signUp();
    expect((await create(u, { driver: "gemini" })).json.error).toBe("unknown_driver");
    expect((await create(u, { driver: "openai-compatible", flavor: "nope" })).json.error).toBe("unknown_driver");
    expect((await create(u, { driver: "anthropic", color: "#ff0000", config: { apiKey: "k" } })).json.error).toBe("bad_color");
    expect((await create(u, { driver: "openai-compatible", flavor: "litellm", config: { apiKey: "k" } })).json.error).toBe("missing_base_url");
    expect((await create(u, { driver: "openai-compatible", flavor: "custom", config: { apiKey: "k", baseUrl: "https://10.0.0.8" } })).json.error).toBe("bad_base_url");
    expect((await create(u, { driver: "claude-code", config: { apiKey: "sk-ant-x" } })).json.error).toBe("no_keys_for_agents");
    // A local server only the runner can reach: saved without a check, on the runner.
    const ollama = await create(u, { driver: "openai-compatible", flavor: "ollama" });
    expect(ollama.json.connection).toMatchObject({ host: "runner:*", label: "Ollama", status: null });
  });

  it("is scoped to the account", async () => {
    vendor("https://anthropic.test/v1", "sk-ant-mine");
    const a = await signUp();
    const b = await signUp();
    const con = (await create(a, { driver: "anthropic", config: { apiKey: "sk-ant-mine" } })).json.connection;
    expect((await b.api("GET", "/api/connections")).json.connections).toEqual([]);
    expect((await b.api("PATCH", `/api/connections/${con.id}`, { label: "mine now" })).status).toBe(404);
    expect((await b.api("DELETE", `/api/connections/${con.id}`)).status).toBe(404);
  });

  it("can't be deleted while a role's chain uses it", async () => {
    vendor("https://anthropic.test/v1", "sk-ant-role", ["claude-sonnet-5-5"]);
    const u = await signUp();
    const con = (await create(u, { driver: "anthropic", config: { apiKey: "sk-ant-role" } })).json.connection;
    const put = await u.api("PUT", "/api/roles/code.builder", { chain: [{ connectionId: con.id, model: "claude-sonnet-5-5" }], policy: { onUsageLimit: "wait", maxWaitMin: 30 } });
    expect(put.json.role).toMatchObject({ source: "account", policy: { onUsageLimit: "wait", maxWaitMin: 30 }, links: [{ skip: null }] });
    expect((await u.api("PUT", "/api/roles/code.builder", { chain: [{ connectionId: "con_0000000000", model: "x" }] })).json.error).toBe("bad_chain");

    const blocked = await u.api("DELETE", `/api/connections/${con.id}`);
    expect(blocked).toMatchObject({ status: 409, json: { error: "in_use", roles: [{ role: "code.builder", projectId: null }] } });
    await u.api("PUT", "/api/roles/code.builder", { chain: [] });
    expect((await u.api("DELETE", `/api/connections/${con.id}`)).status).toBe(200);
  });

  it("moves between hosts its driver can run on, and nowhere else", async () => {
    const u = await signUp();
    const claude = (await create(u, { driver: "claude-code" })).json.connection;
    expect(claude).toMatchObject({ host: "runner:*", hosts: ["runner", "computer"], logout: "claude auth logout" });
    const pinned = await u.api("PATCH", `/api/connections/${claude.id}`, { host: "runner:mac-1" });
    expect(pinned.json.connection).toMatchObject({ host: "runner:mac-1", status: null });
    expect((await u.api("PATCH", `/api/connections/${claude.id}`, { host: "computer" })).json.connection.host).toBe("computer");
    expect(await u.api("PATCH", `/api/connections/${claude.id}`, { host: "server" })).toMatchObject({ status: 400, json: { error: "bad_host" } });
    // Codex runs only on the user's machines.
    const codex = (await create(u, { driver: "codex" })).json.connection;
    expect(await u.api("PATCH", `/api/connections/${codex.id}`, { host: "computer" })).toMatchObject({ status: 400, json: { error: "bad_host" } });
    expect(await create(u, { driver: "codex", host: "computer" })).toMatchObject({ status: 400, json: { error: "bad_host" } });
  });

  it("signing out forgets a key but keeps the connection in its roles", async () => {
    vendor("https://anthropic.test/v1", "sk-ant-out1", ["claude-sonnet-5-5"]);
    const u = await signUp();
    const con = (await create(u, { driver: "anthropic", config: { apiKey: "sk-ant-out1" } })).json.connection;
    await u.api("PUT", "/api/roles/chat", { chain: [{ connectionId: con.id, model: "claude-sonnet-5-5" }] });
    const out = await u.api("POST", `/api/connections/${con.id}/sign-out`);
    expect(out.json.connection).toMatchObject({ id: con.id, public: {}, status: { auth: "unauthenticated", error: { reason: "unauthenticated" } } });
    expect(out.json.connection.public.last4).toBeUndefined();
    const row = await env.DB.prepare(`SELECT * FROM connections WHERE id = ?`).bind(con.id).first<any>();
    expect(await readConfig(env, row)).toEqual({});
    const chat = ((await u.api("GET", "/api/roles")).json.roles as any[]).find((r) => r.role === "chat");
    expect(chat).toMatchObject({ source: "account", chain: [{ connectionId: con.id }] });
  });

  it("an agent on the user's machine signs out with its own command, shipwith never runs it there", async () => {
    const u = await signUp();
    const claude = (await create(u, { driver: "claude-code" })).json.connection;
    expect((await u.api("POST", `/api/connections/${claude.id}/sign-out`)).json).toMatchObject({ connection: { id: claude.id }, command: "claude auth logout" });
    const cursor = (await create(u, { driver: "cursor" })).json.connection;
    expect(await u.api("POST", `/api/connections/${cursor.id}/sign-out`)).toMatchObject({ status: 400, json: { error: "no_sign_out" } });
  });

  it("roles without a chain default to the account's connections", async () => {
    vendor("https://anthropic.test/v1", "sk-ant-def", ["claude-sonnet-5-5"]);
    const u = await signUp();
    const con = (await create(u, { driver: "anthropic", config: { apiKey: "sk-ant-def" } })).json.connection;
    const roles = (await u.api("GET", "/api/roles")).json.roles as any[];
    expect(roles.map((r) => r.role)).toEqual(["spec.writer", "spec.reviewers", "code.builder", "code.reviewers", "chat", "fast", "background"]);
    expect(roles.find((r) => r.role === "chat")).toMatchObject({ source: "default", chain: [{ connectionId: con.id, model: "claude-sonnet-5-5" }] });
    expect(roles.find((r) => r.role === "fast").chain[0].model).toBe("claude-haiku-5-5");
  });

  it("a credentials sign-in verifies the key, goes back to waiting on a bad one, and belongs to its session", async () => {
    vendor("https://openai.test/v1", "sk-openai-good", ["gpt-5.6-terra"]);
    const u = await signUp();
    const con = (await create(u, { driver: "openai-compatible", flavor: "openai", config: { apiKey: "sk-openai-good" } })).json.connection;
    const flow = (await u.api("POST", `/api/connections/${con.id}/auth`)).json.flow;
    expect(flow).toMatchObject({ phase: "waiting", interaction: { kind: "credentials", fields: [{ id: "apiKey", secret: true }] } });

    const other = await signUp(); // another session can't touch it (it can't even see the connection)
    expect((await other.api("POST", `/api/connections/${con.id}/auth/${flow.id}`, { action: "cancel" })).status).toBe(404);

    const wrong = (await u.api("POST", `/api/connections/${con.id}/auth/${flow.id}`, { action: "complete", payload: { apiKey: "sk-openai-bad" } })).json.flow;
    expect(wrong).toMatchObject({ phase: "waiting", message: expect.stringMatching(/didn't accept/) });
    const ok = (await u.api("POST", `/api/connections/${con.id}/auth/${flow.id}`, { action: "complete", payload: { apiKey: "sk-openai-good" } })).json.flow;
    expect(ok.phase).toBe("succeeded");
    // A newer flow replaces an older one.
    const again = (await u.api("POST", `/api/connections/${con.id}/auth`)).json.flow;
    const old = await env.DB.prepare(`SELECT flow FROM auth_flows WHERE id = ?`).bind(flow.id).first<{ flow: string }>();
    expect(again.id).not.toBe(flow.id);
    expect(JSON.parse(old!.flow).phase).toBe("succeeded"); // finished flows stay finished
  });

  it("an OpenRouter sign-in is a PKCE browser flow with a server-held verifier", async () => {
    net.on("https://openrouter.test/api/v1/key", () => json(200, { data: { label: "k", usage: 0, limit: null } }));
    net.on("https://openrouter.test/api/v1/models", () => json(200, { data: [{ id: "anthropic/claude-sonnet-5.5" }] }));
    const u = await signUp();
    const con = (await create(u, { driver: "openrouter", config: { apiKey: "sk-or-v1-first" } })).json.connection;
    const flow = (await u.api("POST", `/api/connections/${con.id}/auth`)).json.flow;
    expect(flow.interaction).toMatchObject({ kind: "browser", acceptsCallbackPaste: true });
    const url = new URL(flow.interaction.url);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    expect(JSON.stringify(flow)).not.toMatch(/verifier/);

    let sent: any = null;
    net.on("https://openrouter.test/api/v1/auth/keys", async (req) => ((sent = await req.json()), json(200, { key: "sk-or-v1-from-oauth" })), "POST");
    const done = (await u.api("POST", `/api/connections/${con.id}/auth/${flow.id}`, { action: "complete", payload: { code: "cb-code" } })).json.flow;
    expect(done.phase).toBe("succeeded");
    expect(sent).toMatchObject({ code: "cb-code", code_challenge_method: "S256", code_verifier: expect.stringMatching(/^[\w-]{40,}$/) });
    const row = await env.DB.prepare(`SELECT * FROM connections WHERE id = ?`).bind(con.id).first<any>();
    expect((await readConfig(env, row)).apiKey).toBe("sk-or-v1-from-oauth");
  });

  it("the catalog is public and CDN cached", async () => {
    const r = await call("GET", "/api/catalog"); // no token

    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ version: 1, drivers: { "claude-code": { models: expect.any(Array) } } });
    expect(r.headers.get("cache-control")).toBe("public, max-age=600");
  });
});

describe("backfill from connectors", () => {
  it("migrates each old key once, under a derived id and its own AAD", async () => {
    const u = await signUp();
    await putConnector(env, u.account.id, "llm:anthropic", { key: "sk-ant-legacy-9999" }, { last4: "9999" });
    await putConnector(env, u.account.id, "llm:litellm", { key: "sk-lite-legacy", baseUrl: PROXY }, { last4: "gacy", host: "llm.acme.test" });
    await putConnector(env, u.account.id, "openrouter", { key: "sk-or-v1-legacy" }, { last4: "gacy", label: "laptop", source: "oauth" });
    await putConnector(env, u.account.id, "slack", { botToken: "xoxb" }, {}); // not a model key

    expect(await migrateLegacy(env, u.account.id)).toBe(3);
    expect(await migrateLegacy(env, u.account.id)).toBe(0); // idempotent
    const rows = await listConnections(env, u.account.id);
    expect(rows.map((r) => [r.driver, r.flavor]).sort()).toEqual([
      ["anthropic", null],
      ["openai-compatible", "litellm"],
      ["openrouter", null],
    ]);
    const anthropic = rows.find((r) => r.driver === "anthropic")!;
    expect(anthropic.id).toBe(await legacyConnectionId(u.account.id, "llm:anthropic"));
    expect(JSON.parse(anthropic.public)).toMatchObject({ last4: "9999", source: "backfill", legacyKind: "llm:anthropic" });
    expect(await readConfig(env, anthropic)).toEqual({ apiKey: "sk-ant-legacy-9999" });
    expect(await readConfig(env, rows.find((r) => r.flavor === "litellm")!)).toEqual({ apiKey: "sk-lite-legacy", baseUrl: PROXY });
    expect(JSON.parse(rows.find((r) => r.driver === "openrouter")!.public).keyLabel).toBe("laptop");
  });

  it("a deleted connection doesn't come back from its old row", async () => {
    const u = await signUp();
    await putConnector(env, u.account.id, "llm:xai", { key: "xai-legacy-0001" }, { last4: "0001" });
    const [row] = await listConnections(env, u.account.id);
    expect((await u.api("DELETE", `/api/connections/${row.id}`)).status).toBe(200);
    expect(await listConnections(env, u.account.id)).toEqual([]);
    expect(await env.DB.prepare(`SELECT 1 FROM connectors WHERE account_id = ? AND kind = 'llm:xai'`).bind(u.account.id).first()).toBeNull();
  });
});

describe("/api/keys and /api/providers adapters", () => {
  it("save, report and remove a provider key as a connection", async () => {
    vendor("https://openai.test/v1", "sk-openai-adapter", ["gpt-5.6-terra", "whisper-1"]);
    const u = await signUp();
    const put = await u.api("PUT", "/api/keys/openai", { key: "sk-openai-adapter" });
    expect(put.json).toMatchObject({ connected: true, last4: "pter", models: 1 });
    const rows = await listConnections(env, u.account.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ driver: "openai-compatible", flavor: "openai", label: "OpenAI" });
    expect(JSON.parse(rows[0].public)).toMatchObject({ legacyKind: "llm:openai", last4: "pter" });
    expect((await u.api("GET", "/api/providers")).json.openai).toMatchObject({ connected: true, last4: "pter" });

    // A second save updates the same connection rather than adding one.
    await u.api("PUT", "/api/keys/openai", { key: "sk-openai-adapter" });
    expect(await listConnections(env, u.account.id)).toHaveLength(1);

    expect((await u.api("DELETE", "/api/keys/openai")).status).toBe(200);
    expect(await listConnections(env, u.account.id)).toEqual([]);
    expect((await u.api("GET", "/api/providers")).json.openai.connected).toBe(false);
  });
});
