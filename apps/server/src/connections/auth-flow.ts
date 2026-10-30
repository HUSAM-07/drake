// The server side of sign-in flows (01-runtimes.md §7). Every sign-in is one AuthFlow, whatever
// the vendor: a key pasted into a form (credentials), OpenRouter's PKCE page (browser), or the
// vendor's own CLI login in a terminal on the user's machine (terminal), verified by the runner's
// next probe. We never see subscription credentials: the vendor's CLI keeps them.
//
// One flow per connection at a time, owned by the web session that started it, five minutes long.
import { advanceFlow, AUTH_FLOW_TTL_MS, credentialFields, defaultRuntime, isTerminalPhase, joinDriverId, type AuthFlow, type ConnectionStatus } from "@shipwith/core";
import { b64url, decryptJson, encryptJson, randomToken } from "../crypto";
import type { Env } from "../env";
import { proxyProblem } from "../connectors/llm";
import { exchangeOpenRouterCode } from "../connectors/openrouter";
import { agentStatus, fetchModelIds, ProviderUnavailable } from "./probe";
import { hubStub, specFromConfig } from "./resolve";
import { getConnection, readConfig, updateConnection, writeStatus, type ConnectionPublic, type ConnectionRow } from "./store";

const runtime = defaultRuntime();

export class FlowError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: 400 | 403 | 404 | 409 = 400,
  ) {
    super(message);
  }
}

interface FlowRow {
  id: string;
  account_id: string;
  connection_id: string;
  session_key: string;
  flow: string;
  secret_enc: string | null;
  expires_at: number;
}

/** Server-only state of a flow. */
interface FlowSecret {
  verifier?: string;
}

const flowAad = (id: string) => `auth_flow:${id}`;
const isLocal = (row: ConnectionRow) => row.flavor === "ollama" || row.flavor === "lmstudio";

async function save(env: Env, row: FlowRow, flow: AuthFlow): Promise<AuthFlow> {
  await env.DB.prepare(`UPDATE auth_flows SET flow = ?, updated_at = ? WHERE id = ?`).bind(JSON.stringify(flow), Date.now(), row.id).run();
  return flow;
}

async function pkceChallenge(verifier: string): Promise<string> {
  return b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
}

/** Starts a sign-in for a connection, replacing any flow already running for it. */
export async function startFlow(env: Env, accountId: string, sessionKey: string, conn: ConnectionRow, method?: string): Promise<AuthFlow> {
  const driverId = joinDriverId(conn.driver, conn.flavor);
  const info = runtime.get(driverId);
  if (!info) throw new FlowError("unsupported", "This server version can't sign in to that connection.");
  // One flow per connection: an older one (any session's) is cancelled.
  const old = await env.DB.prepare(`SELECT * FROM auth_flows WHERE connection_id = ?`).bind(conn.id).all<FlowRow>();
  for (const r of old.results ?? []) {
    const f = JSON.parse(r.flow) as AuthFlow;
    if (!isTerminalPhase(f.phase)) await save(env, r, { ...f, phase: "cancelled", message: "Replaced by a newer sign-in." });
  }

  const id = `flow_${randomToken(12)}`;
  const now = Date.now();
  let flow: AuthFlow = { id, connectionId: conn.id, phase: "starting", expiresAt: now + AUTH_FLOW_TTL_MS };
  let secret: FlowSecret | null = null;

  if (conn.driver === "openrouter" && method !== "credentials") {
    const verifier = randomToken(32);
    secret = { verifier };
    const callback = `${env.PUBLIC_URL.replace(/\/$/, "")}/app/connect/openrouter?flow=${encodeURIComponent(id)}&connection=${encodeURIComponent(conn.id)}`;
    const url = `${env.OPENROUTER_AUTH_URL ?? "https://openrouter.ai/auth"}?callback_url=${encodeURIComponent(callback)}&code_challenge=${await pkceChallenge(verifier)}&code_challenge_method=S256`;
    flow = advanceFlow(flow, "waiting", now, { interaction: { kind: "browser", url, acceptsCallbackPaste: true } });
  } else if (info.family === "api" && isLocal(conn)) {
    // Nothing to sign in to: the check is whether the runner sees the local server.
    flow = advanceFlow(advanceFlow(flow, "waiting", now), "verifying", now, { message: "Checking your machine for it…" });
  } else if (info.family === "api") {
    flow = advanceFlow(flow, "waiting", now, { interaction: { kind: "credentials", fields: credentialFields(driverId) } });
  } else if (info.family === "agent" && info.login) {
    // The vendor's own login, in a terminal on the user's machine (the Mac app opens it; the CLI prints it).
    const command = conn.host === "computer" && info.login.remote ? info.login.remote : info.login.command;
    flow = advanceFlow(flow, "waiting", now, { interaction: { kind: "terminal", command, sessionId: id }, message: `Run \`${command}\` on the machine where your runner runs, then come back.` });
  } else {
    throw new FlowError("no_sign_in", `${info.label} doesn't need a sign-in.`);
  }

  await env.DB.prepare(`INSERT INTO auth_flows (id, account_id, connection_id, session_key, flow, secret_enc, expires_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, accountId, conn.id, sessionKey, JSON.stringify(flow), secret ? await encryptJson(env.ENCRYPTION_KEY, secret, flowAad(id)) : null, flow.expiresAt, now)
    .run();
  if (info.family === "agent" || isLocal(conn)) await hubStub(env, accountId).probeRunners(accountId, [driverId]).catch(() => {});
  return flow.phase === "verifying" ? (await pollFlow(env, accountId, conn.id, id)).flow : flow;
}

async function loadFlow(env: Env, accountId: string, connectionId: string, flowId: string): Promise<{ row: FlowRow; flow: AuthFlow }> {
  const row = await env.DB.prepare(`SELECT * FROM auth_flows WHERE id = ? AND account_id = ? AND connection_id = ?`).bind(flowId, accountId, connectionId).first<FlowRow>();
  if (!row) throw new FlowError("not_found", "No such sign-in.", 404);
  const flow = JSON.parse(row.flow) as AuthFlow;
  // Expiry is applied on read: a flow nobody finished just fails.
  const now = Date.now();
  if (!isTerminalPhase(flow.phase) && now > flow.expiresAt) return { row, flow: await save(env, row, advanceFlow(flow, "failed", now)) };
  return { row, flow };
}

/**
 * Re-evaluates a flow that waits on the outside world: a terminal sign-in (or a local server) is
 * done when a runner reports the agent signed in. Used by the events stream.
 */
export async function pollFlow(env: Env, accountId: string, connectionId: string, flowId: string): Promise<{ flow: AuthFlow }> {
  const { row, flow } = await loadFlow(env, accountId, connectionId, flowId);
  if (isTerminalPhase(flow.phase) || (flow.interaction?.kind !== "terminal" && flow.phase !== "verifying")) return { flow };
  const conn = await getConnection(env, accountId, connectionId);
  if (!conn) return { flow: await save(env, row, advanceFlow(flow, "failed", Date.now(), { message: "The connection was deleted." })) };
  const { status } = agentStatus(await hubStub(env, accountId).runners(accountId), joinDriverId(conn.driver, conn.flavor));
  if (status.auth !== "authenticated") return { flow };
  await writeStatus(env, conn.id, status);
  const now = Date.now();
  const verified = flow.phase === "waiting" ? advanceFlow(flow, "verifying", now) : flow;
  return { flow: await save(env, row, advanceFlow(verified, "succeeded", now, { message: signedInMessage(status) })) };
}

const signedInMessage = (s: ConnectionStatus) => (s.account?.email ? `Signed in as ${s.account.email}.` : s.account?.plan ? `Signed in (${s.account.plan}).` : "Signed in.");

/** The client's move on a flow: finish it (with the key, or the callback code), re-check, or cancel. */
export async function actOnFlow(env: Env, accountId: string, sessionKey: string, conn: ConnectionRow, flowId: string, action: string, payload: Record<string, unknown> = {}): Promise<AuthFlow> {
  const { row, flow } = await loadFlow(env, accountId, conn.id, flowId);
  if (row.session_key !== sessionKey) throw new FlowError("other_session", "This sign-in was started in another session.", 403);
  const now = Date.now();
  if (action === "cancel") return save(env, row, advanceFlow(flow, "cancelled", now));
  if (action !== "complete" && action !== "respond") throw new FlowError("bad_action", "The action must be complete, respond or cancel.");
  if (isTerminalPhase(flow.phase)) return flow;

  const kind = flow.interaction?.kind;
  if (kind === "terminal" || (!kind && flow.phase === "verifying")) {
    await hubStub(env, accountId).probeRunners(accountId, [joinDriverId(conn.driver, conn.flavor)]).catch(() => {});
    const polled = await pollFlow(env, accountId, conn.id, flowId);
    if (polled.flow.phase !== "waiting" || kind !== "terminal") return polled.flow;
    return save(env, row, advanceFlow(polled.flow, "verifying", now, { message: "Waiting for your runner to report the sign-in…" }));
  }

  if (kind === "browser") {
    const code = typeof payload.code === "string" ? payload.code.trim() : "";
    if (!code) throw new FlowError("missing_code", "Paste the code from the callback.");
    const secret = row.secret_enc ? await decryptJson<FlowSecret>(env.ENCRYPTION_KEY, row.secret_enc, flowAad(row.id)) : {};
    if (!secret.verifier) throw new FlowError("bad_flow", "This sign-in has no verifier. Start again.");
    let key: string;
    try {
      key = await exchangeOpenRouterCode(env, code, secret.verifier);
    } catch (err) {
      return save(env, row, advanceFlow(flow, "failed", now, { message: (err as Error).message }));
    }
    const pub: ConnectionPublic = { ...(JSON.parse(conn.public || "{}") as ConnectionPublic), last4: key.slice(-4), source: "oauth" };
    await updateConnection(env, conn, { config: { ...(await readConfig(env, conn)), apiKey: key }, public: pub, status: { checkedAt: now, installed: null, version: null, auth: "authenticated" } });
    return save(env, row, advanceFlow(advanceFlow(flow, "verifying", now), "succeeded", now, { message: "OpenRouter is connected." }));
  }

  // credentials: verify by listing models, then save.
  const apiKey = typeof payload.apiKey === "string" ? payload.apiKey.trim() : "";
  const baseUrl = typeof payload.baseUrl === "string" && payload.baseUrl.trim() ? payload.baseUrl.trim().replace(/\/+$/, "") : undefined;
  const fields = kind === "credentials" ? flow.interaction!.fields : [];
  if (fields.some((f) => f.id === "apiKey") && !apiKey) throw new FlowError("missing_key", "Add the key.");
  if (baseUrl) {
    const problem = proxyProblem(env, baseUrl);
    if (problem) return save(env, row, { ...flow, message: problem });
  } else if (fields.some((f) => f.id === "baseUrl" && f.label === "Server URL")) throw new FlowError("missing_base_url", "Add your server's URL.");
  const config = { ...(await readConfig(env, conn)), ...(apiKey ? { apiKey } : {}), ...(baseUrl ? { baseUrl } : {}) };
  const check = specFromConfig(env, conn, config);
  if (!check) throw new FlowError("missing_key", "Add the key.");
  const verifying = await save(env, row, advanceFlow(flow, "verifying", now));
  let ids: string[] | null;
  try {
    ids = await fetchModelIds(check, conn.label);
  } catch (err) {
    return save(env, row, advanceFlow(verifying, "waiting", Date.now(), { message: err instanceof ProviderUnavailable ? err.message : "Couldn't check the key." }));
  }
  if (!ids) return save(env, row, advanceFlow(verifying, "waiting", Date.now(), { message: `${conn.label} didn't accept that key.` }));
  const pub: ConnectionPublic = { ...(JSON.parse(conn.public || "{}") as ConnectionPublic), ...(config.apiKey ? { last4: config.apiKey.slice(-4) } : {}), ...(baseUrl ? { host: new URL(baseUrl).host } : {}), source: "paste" };
  await updateConnection(env, conn, { config, public: pub, status: { checkedAt: Date.now(), installed: null, version: null, auth: "authenticated", models: ids.length } });
  return save(env, row, advanceFlow(verifying, "succeeded", Date.now(), { message: `Connected: ${ids.length} models.` }));
}
