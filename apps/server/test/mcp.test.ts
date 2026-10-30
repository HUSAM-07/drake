// shipwith's MCP endpoint for runs in the user's own agent: run tokens (signed, scoped to one run,
// short-lived) and the JSON-RPC envelope around the bot's tools.
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { b64url, fromB64url } from "../src/crypto";
import { issueRunToken, verifyRunToken, type RunClaims } from "../src/mcp";
import { call, signUp } from "./client";

const claims: RunClaims = { accountId: "acct_1", botId: "bot_1", runId: "run_1", jobId: "job_1" };
const rpc = (token: string | null, body: unknown) => call("POST", "/api/mcp", { token: token ?? undefined, body });

describe("run tokens", () => {
  it("round-trip the run they were issued for", async () => {
    const t = await issueRunToken(env, claims, 60_000);
    expect(t).toMatch(/^mcp1\./);
    expect(await verifyRunToken(env, t)).toEqual(claims);
  });

  it("expire", async () => {
    expect(await verifyRunToken(env, await issueRunToken(env, claims, -1))).toBeNull();
  });

  it("can't be forged, edited or replayed under another server key", async () => {
    const t = await issueRunToken(env, claims, 60_000);
    const [prefix, payload, sig] = t.split(".");
    const body = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    const edited = b64url(new TextEncoder().encode(JSON.stringify({ ...body, b: "bot_other" })));
    expect(await verifyRunToken(env, `${prefix}.${edited}.${sig}`)).toBeNull();
    expect(await verifyRunToken(env, `${prefix}.${payload}.${"0".repeat(sig.length)}`)).toBeNull();
    expect(await verifyRunToken(env, `mcp0.${payload}.${sig}`)).toBeNull();
    expect(await verifyRunToken({ ...env, ENCRYPTION_KEY: "another-server" }, t)).toBeNull();
    expect(await verifyRunToken(env, "")).toBeNull();
    expect(await verifyRunToken(env, null)).toBeNull();
  });
});

describe("POST /api/mcp", () => {
  it("needs a run token", async () => {
    const r = await rpc(null, { jsonrpc: "2.0", id: 1, method: "ping" });
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe(-32001);
    expect((await rpc(await issueRunToken(env, claims, -1), { jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(401);
  });

  it("answers initialize and ping, and echoes the client's protocol version", async () => {
    const t = await issueRunToken(env, claims, 60_000);
    const init = await rpc(t, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } });
    expect(init.json).toEqual({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-03-26", capabilities: { tools: { listChanged: false } }, serverInfo: { name: "shipwith", version: "1" } } });
    expect((await rpc(t, { jsonrpc: "2.0", id: "p", method: "ping" })).json).toEqual({ jsonrpc: "2.0", id: "p", result: {} });
  });

  it("notifications get no answer; unknown methods and bad JSON get JSON-RPC errors", async () => {
    const t = await issueRunToken(env, claims, 60_000);
    expect((await rpc(t, { jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    expect((await rpc(t, { jsonrpc: "2.0", id: 2, method: "resources/list" })).json.error).toEqual({ code: -32601, message: "Unknown method resources/list" });
    const bad = await rpc(t, "{not json");
    expect(bad.status).toBe(400);
    expect(bad.json.error.code).toBe(-32700);
  });

  it("answers batches, leaving out notifications", async () => {
    const t = await issueRunToken(env, claims, 60_000);
    const r = await rpc(t, [{ jsonrpc: "2.0", id: 1, method: "ping" }, { jsonrpc: "2.0", method: "notifications/initialized" }, { jsonrpc: "2.0", id: 2, method: "ping" }]);
    expect(r.json.map((m: { id: number }) => m.id)).toEqual([1, 2]);
  });

  it("a token for a run that's no longer the bot's current one lists no tools", async () => {
    const u = await signUp();
    const [primary] = (await u.api("GET", "/api/bots")).json;
    const t = await issueRunToken(env, { accountId: u.account.id, botId: primary.id, runId: "run_finished", jobId: "job_1" }, 60_000);
    expect((await rpc(t, { jsonrpc: "2.0", id: 3, method: "tools/list" })).json.error).toEqual({ code: -32002, message: "This turn is over" });
  });

  it("has no server-to-client stream", async () => {
    expect((await call("GET", "/api/mcp")).status).toBe(405);
    expect((await call("DELETE", "/api/mcp")).status).toBe(405);
  });
});
