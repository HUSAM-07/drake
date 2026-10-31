// The connections API (01-runtimes.md §3.3): connections (no secrets out), their status and
// models, sign-in flows, roles, and the public model catalog. /api/providers* and /api/keys/*
// stay as thin adapters over the same rows (connectors/llm.ts) for one release.
import { defaultRuntime, FLAVORS, isFlavor, isRole, joinDriverId, ROLE_IDS, splitDriverId, type ModelSelection, type RoleId, type RolePolicy } from "@shipwith/core";
import { Hono, type Context } from "hono";
import { bearer, type AppEnv } from "../auth";
import { sha256 } from "../crypto";
import { proxyProblem } from "../connectors/llm";
import { actOnFlow, FlowError, pollFlow, startFlow } from "./auth-flow";
import { getCatalog } from "./catalog";
import { checkConnection, connectionModels, fetchModelIds, ProviderUnavailable } from "./probe";
import { parseRoleRow, resolveRole, specFromConfig } from "./resolve";
import { deleteConnection, getConnection, insertConnection, listConnections, readConfig, rolesUsing, toView, updateConnection, type ConnectionConfig, type ConnectionPublic, type ConnectionRow } from "./store";

const runtime = defaultRuntime();
const HOST = /^(any|server|computer|runner:\*|runner:[A-Za-z0-9_-]{1,64})$/;
/** An accent token name, never a hex (the design guard). */
const COLOR = /^[a-z][a-z0-9-]{0,30}$/;
const MAX_CHAIN = 8;

async function body<T>(c: Context): Promise<Partial<T>> {
  try {
    return (await c.req.json()) as Partial<T>;
  } catch {
    return {};
  }
}

const bad = (c: Context, error: string, detail?: string, status: 400 | 404 | 409 | 502 = 400) => c.json({ error, ...(detail ? { detail } : {}) }, status);

/** Flows belong to the web session that started them. */
const sessionKey = async (c: Context) => sha256(bearer(c) ?? "");

function cleanConfig(raw: unknown): ConnectionConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const s = (v: unknown, max = 2000) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const env = r.env && typeof r.env === "object" ? Object.fromEntries(Object.entries(r.env as Record<string, unknown>).filter(([k, v]) => /^[A-Z_][A-Z0-9_]{0,63}$/.test(k) && typeof v === "string").slice(0, 32)) : undefined;
  const out: ConnectionConfig = {};
  const apiKey = s(r.apiKey, 500);
  const baseUrl = s(r.baseUrl, 500)?.replace(/\/+$/, "");
  const binaryPath = s(r.binaryPath, 500);
  if (apiKey) out.apiKey = apiKey;
  if (baseUrl) out.baseUrl = baseUrl;
  if (binaryPath) out.binaryPath = binaryPath;
  if (env && Object.keys(env).length) out.env = env as Record<string, string>;
  return out;
}

/** Checks an api connection's config by listing its models. Returns an error response, or the model count. */
async function verifyApi(c: Context<AppEnv>, row: Pick<ConnectionRow, "driver" | "flavor" | "label">, config: ConnectionConfig): Promise<Response | number> {
  const f = isFlavor(row.flavor) ? FLAVORS[row.flavor] : null;
  if (f?.local) return 0; // only the user's runner can reach it
  if (f?.baseUrl === null && !config.baseUrl) return bad(c, "missing_base_url", `Add your ${f.label} server's URL.`);
  if (config.baseUrl) {
    const problem = proxyProblem(c.env, config.baseUrl);
    if (problem) return bad(c, "bad_base_url", problem);
  }
  const spec = specFromConfig(c.env, row, config);
  if (!spec) return bad(c, "missing_key", "Add the key.");
  try {
    const ids = await fetchModelIds(spec, row.label);
    return ids ? ids.length : bad(c, "invalid_key", `${row.label} didn't accept that key.`);
  } catch (err) {
    return bad(c, "provider_unavailable", err instanceof ProviderUnavailable ? err.message : `Couldn't reach ${row.label}.`);
  }
}

/**
 * Where a connection may run. Agents and local model servers run on a runner (one, or any) or the
 * cloud computer, where the driver allows it; API connections anywhere. Null: not allowed.
 */
function pickHost(driverId: string, requested: string | undefined): string | null {
  const info = runtime.get(driverId);
  if (!info) return null;
  const { flavor } = splitDriverId(driverId);
  const pinned = (isFlavor(flavor) && !!FLAVORS[flavor].local) || info.family === "agent";
  if (!pinned) return HOST.test(requested ?? "any") ? (requested ?? "any") : null;
  const onRunner = info.hosts.includes("runner");
  if (requested === undefined) return onRunner ? "runner:*" : "computer";
  if (requested.startsWith("runner:")) return onRunner && HOST.test(requested) ? requested : null;
  return requested === "computer" && info.hosts.includes("computer") ? "computer" : null;
}

export const connectionsApi = new Hono<AppEnv>();

connectionsApi.get("/connections", async (c) => {
  const rows = await listConnections(c.env, c.get("account").id);
  return c.json({ connections: rows.map(toView) });
});

connectionsApi.post("/connections", async (c) => {
  const a = c.get("account");
  const b = await body<{ driver: string; flavor: string | null; label: string; host: string; color: string | null; config: unknown }>(c);
  const driverId = joinDriverId(String(b.driver ?? ""), b.flavor ?? null);
  const info = runtime.get(driverId);
  if (!info) return bad(c, "unknown_driver", `This server doesn't support "${driverId}".`);
  const { driver, flavor } = splitDriverId(driverId);
  const local = isFlavor(flavor) && !!FLAVORS[flavor].local;
  const host = pickHost(driverId, b.host);
  if (!host) return bad(c, "bad_host", `${info.label} can't run there.`);
  if (b.color != null && !COLOR.test(b.color)) return bad(c, "bad_color", "Use an accent token name.");
  const label = (typeof b.label === "string" && b.label.trim()) || (isFlavor(flavor) ? FLAVORS[flavor].label : info.label);
  const config = cleanConfig(b.config);
  const pub: ConnectionPublic = { source: "paste", ...(config.apiKey ? { last4: config.apiKey.slice(-4) } : {}), ...(config.baseUrl ? { host: new URL(config.baseUrl).host } : {}) };
  let models: number | null = null;
  if (info.family === "api") {
    const v = await verifyApi(c, { driver, flavor, label }, config);
    if (typeof v !== "number") return v;
    models = local ? null : v;
  } else if (config.apiKey) return bad(c, "no_keys_for_agents", "Agents sign in with the vendor's own login on your machine; shipwith never holds those credentials.");
  const row = await insertConnection(c.env, a.id, {
    driver,
    flavor,
    label,
    host,
    color: b.color ?? null,
    config,
    public: pub,
    status: info.family === "api" && !local ? { checkedAt: Date.now(), installed: null, version: null, auth: "authenticated", models: models ?? 0 } : null,
  });
  return c.json({ connection: toView(row) }, 201);
});

connectionsApi.patch("/connections/:id", async (c) => {
  const a = c.get("account");
  const row = await getConnection(c.env, a.id, c.req.param("id"));
  if (!row) return bad(c, "not_found", undefined, 404);
  const b = await body<{ label: string; color: string | null; disabled: boolean; host: string; config: unknown }>(c);
  if (b.color != null && !COLOR.test(b.color)) return bad(c, "bad_color", "Use an accent token name.");
  const host = typeof b.host === "string" ? pickHost(joinDriverId(row.driver, row.flavor), b.host) : undefined;
  if (host === null) return bad(c, "bad_host", `${row.label} can't run there.`);
  let config: ConnectionConfig | undefined;
  let pub: ConnectionPublic | undefined;
  if (b.config !== undefined) {
    // Merged over the saved config: a PATCH with only a new base URL keeps the key.
    config = { ...(await readConfig(c.env, row)), ...cleanConfig(b.config) };
    if (runtime.family(joinDriverId(row.driver, row.flavor)) === "api") {
      const v = await verifyApi(c, row, config);
      if (typeof v !== "number") return v;
    }
    pub = { ...(JSON.parse(row.public || "{}") as ConnectionPublic), ...(config.apiKey ? { last4: config.apiKey.slice(-4) } : {}), ...(config.baseUrl ? { host: new URL(config.baseUrl).host } : {}) };
  }
  const next = await updateConnection(c.env, row, {
    ...(typeof b.label === "string" && b.label.trim() ? { label: b.label.trim() } : {}),
    ...(b.color !== undefined ? { color: b.color } : {}),
    ...(typeof b.disabled === "boolean" ? { disabled: b.disabled } : {}),
    ...(host && host !== row.host ? { host, status: null } : {}),
    ...(config ? { config, public: pub } : {}),
  });
  return c.json({ connection: toView(next) });
});

connectionsApi.delete("/connections/:id", async (c) => {
  const a = c.get("account");
  const row = await getConnection(c.env, a.id, c.req.param("id"));
  if (!row) return bad(c, "not_found", undefined, 404);
  const roles = await rolesUsing(c.env, a.id, row.id);
  if (roles.length) return c.json({ error: "in_use", detail: "Take it out of these roles first.", roles }, 409);
  await deleteConnection(c.env, row);
  return c.json({ ok: true });
});

/**
 * Signs a connection out but keeps it (and the roles that name it). A key is forgotten; an agent on
 * the cloud computer runs its CLI's own sign-out there. On the user's machine shipwith never touches
 * the vendor's login, so the answer is the command to run there.
 */
connectionsApi.post("/connections/:id/sign-out", async (c) => {
  const a = c.get("account");
  const row = await getConnection(c.env, a.id, c.req.param("id"));
  if (!row) return bad(c, "not_found", undefined, 404);
  const driverId = joinDriverId(row.driver, row.flavor);
  const info = runtime.get(driverId);
  if (info?.family === "agent") {
    const logout = info.login?.logout;
    if (!logout) return bad(c, "no_sign_out", `${row.label} has no sign-out command; sign out in the app itself.`);
    if (row.host !== "computer") return c.json({ connection: toView(row), command: logout });
    await c.env.COMPUTER.get(c.env.COMPUTER.idFromName(a.id)).agentLogout(driverId);
    const status = await checkConnection(c.env, row);
    return c.json({ connection: toView({ ...row, status: JSON.stringify(status) }) });
  }
  const { apiKey: _key, ...config } = await readConfig(c.env, row);
  const { last4: _last4, ...pub } = JSON.parse(row.public || "{}") as ConnectionPublic;
  const status = { checkedAt: Date.now(), installed: null, version: null, auth: "unauthenticated" as const, error: { reason: "unauthenticated" as const, message: "Signed out. Add a key to use it again." } };
  const next = await updateConnection(c.env, row, { config, public: pub, status });
  return c.json({ connection: toView(next) });
});

connectionsApi.post("/connections/:id/check", async (c) => {
  const row = await getConnection(c.env, c.get("account").id, c.req.param("id"));
  if (!row) return bad(c, "not_found", undefined, 404);
  return c.json({ status: await checkConnection(c.env, row) });
});

connectionsApi.get("/connections/:id/models", async (c) => {
  const row = await getConnection(c.env, c.get("account").id, c.req.param("id"));
  if (!row) return bad(c, "not_found", undefined, 404);
  try {
    const models = await connectionModels(c.env, row);
    if (!models) return bad(c, "invalid_key", `${row.label} no longer accepts this key.`);
    return c.json({ models }, 200, { "cache-control": "private, max-age=3600" });
  } catch (err) {
    return bad(c, "provider_unavailable", err instanceof ProviderUnavailable ? err.message : `Couldn't reach ${row.label}.`, 502);
  }
});

// ---------------------------------------------------------------- sign-in flows

async function flowCall(c: Context<AppEnv>, fn: (row: ConnectionRow) => Promise<unknown>): Promise<Response> {
  const row = await getConnection(c.env, c.get("account").id, c.req.param("id")!);
  if (!row) return bad(c, "not_found", undefined, 404);
  try {
    return c.json({ flow: await fn(row) });
  } catch (err) {
    if (err instanceof FlowError) return c.json({ error: err.code, detail: err.message }, err.status);
    throw err;
  }
}

connectionsApi.post("/connections/:id/auth", async (c) => {
  const b = await body<{ method: string }>(c);
  const key = await sessionKey(c);
  return flowCall(c, (row) => startFlow(c.env, c.get("account").id, key, row, b.method));
});

connectionsApi.post("/connections/:id/auth/:flow", async (c) => {
  const b = await body<{ action: string; payload: Record<string, unknown> }>(c);
  const key = await sessionKey(c);
  return flowCall(c, (row) => actOnFlow(c.env, c.get("account").id, key, row, c.req.param("flow"), String(b.action ?? ""), b.payload ?? {}));
});

/** Server-sent flow updates until the flow ends (or a minute passes: the client reconnects). */
connectionsApi.get("/connections/:id/auth/:flow/events", async (c) => {
  const accountId = c.get("account").id;
  const connectionId = c.req.param("id");
  const flowId = c.req.param("flow");
  let first;
  try {
    first = (await pollFlow(c.env, accountId, connectionId, flowId)).flow;
  } catch (err) {
    if (err instanceof FlowError) return c.json({ error: err.code, detail: err.message }, err.status);
    throw err;
  }
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const w = writable.getWriter();
  const enc = new TextEncoder();
  const env = c.env;
  const done = (p: string) => ["succeeded", "failed", "cancelled"].includes(p);
  c.executionCtx.waitUntil(
    (async () => {
      let last = JSON.stringify(first);
      await w.write(enc.encode(`data: ${last}\n\n`));
      const until = Date.now() + 60_000;
      while (!done(first.phase) && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 1500));
        const f = (await pollFlow(env, accountId, connectionId, flowId).catch(() => null))?.flow;
        if (!f) break;
        const s = JSON.stringify(f);
        if (s !== last) await w.write(enc.encode(`data: ${s}\n\n`));
        last = s;
        first = f;
      }
      await w.close();
    })().catch(() => w.abort().catch(() => {})),
  );
  return new Response(readable, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
});

// ---------------------------------------------------------------- roles

async function projectOk(c: Context<AppEnv>, projectId: string | null): Promise<boolean> {
  if (!projectId) return true;
  return !!(await c.env.DB.prepare(`SELECT id FROM projects WHERE id = ? AND account_id = ?`).bind(projectId, c.get("account").id).first());
}

connectionsApi.get("/roles", async (c) => {
  const projectId = c.req.query("project") || null;
  if (!(await projectOk(c, projectId))) return bad(c, "not_found", undefined, 404);
  const roles = await Promise.all(ROLE_IDS.map((r) => resolveRole(c.env, c.get("account").id, projectId, r)));
  return c.json({ roles });
});

connectionsApi.put("/roles/:role", async (c) => {
  const a = c.get("account");
  const role = c.req.param("role");
  if (!isRole(role)) return bad(c, "unknown_role");
  const projectId = c.req.query("project") || null;
  if (!(await projectOk(c, projectId))) return bad(c, "not_found", undefined, 404);
  const b = await body<{ chain: ModelSelection[]; policy: Partial<RolePolicy> }>(c);
  if (!Array.isArray(b.chain) || b.chain.length > MAX_CHAIN) return bad(c, "bad_chain", `A chain has 0 to ${MAX_CHAIN} links.`);
  const mine = new Set((await listConnections(c.env, a.id)).map((r) => r.id));
  const chain: ModelSelection[] = [];
  for (const l of b.chain) {
    if (!l || typeof l.connectionId !== "string" || !mine.has(l.connectionId) || typeof l.model !== "string" || !l.model.trim() || l.model.length > 200) return bad(c, "bad_chain", "Each link needs one of your connections and a model.");
    const options = Array.isArray(l.options) ? l.options.filter((o) => o && typeof o.id === "string" && (typeof o.value === "string" || typeof o.value === "boolean")).slice(0, 8) : undefined;
    chain.push({ connectionId: l.connectionId, model: l.model.trim(), ...(options?.length ? { options } : {}) });
  }
  const p = b.policy ?? {};
  if (p.onUsageLimit !== undefined && p.onUsageLimit !== "failover" && p.onUsageLimit !== "wait") return bad(c, "bad_policy");
  const { policy } = parseRoleRow({ chain: "[]", policy: JSON.stringify({ ...(p.onUsageLimit ? { onUsageLimit: p.onUsageLimit } : {}), ...(Number.isFinite(p.maxWaitMin) ? { maxWaitMin: Math.max(0, Math.min(24 * 60, Number(p.maxWaitMin))) } : {}) }) });
  await c.env.DB.prepare(`INSERT INTO roles (account_id, project_id, role, chain, policy, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(account_id, project_id, role) DO UPDATE SET chain = excluded.chain, policy = excluded.policy, updated_at = excluded.updated_at`)
    .bind(a.id, projectId ?? "", role, JSON.stringify(chain), JSON.stringify(policy), Date.now())
    .run();
  return c.json({ role: await resolveRole(c.env, a.id, projectId, role as RoleId) });
});

// ---------------------------------------------------------------- the catalog (public)

export const catalogPublic = new Hono<AppEnv>();

catalogPublic.get("/api/catalog", async (c) => c.json(await getCatalog(c.env), 200, { "cache-control": "public, max-age=600" }));
