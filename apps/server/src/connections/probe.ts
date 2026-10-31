// A connection's status. Api connections: list the models (that doubles as the key check, as
// before) and read usage where the vendor exposes it (OpenRouter's GET /key). Agent connections:
// what the user's runners last reported (runner protocol v4), and a fresh probe request to them.
// Nothing here signs in or starts a turn.
import { classifyFailure, compatAdvisory, defaultRuntime, FLAVORS, isFlavor, joinDriverId, modelsRequest, parseModelList, type ApiLlmSpec, type ConnectionStatus, type Model, type RunnerAgent, type RunnerInfo, type UsageLimits } from "@shipwith/core";
import type { Env } from "../env";
import { checkOpenRouterKey } from "../connectors/openrouter";
import { catalogModels, getCatalog } from "./catalog";
import { hubStub, specFor } from "./resolve";
import { ensureAgentConnections, writeStatus, type ConnectionRow } from "./store";

const runtime = defaultRuntime();

export class ProviderUnavailable extends Error {}

/** The chat model ids a key can use; null when the vendor rejects the key. Throws ProviderUnavailable when it can't be reached. */
export async function fetchModelIds(spec: ApiLlmSpec, label: string): Promise<string[] | null> {
  const { url, headers } = modelsRequest(spec);
  let res: Response;
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  } catch (err) {
    throw new ProviderUnavailable(`${label} couldn't be reached: ${(err as Error).message}`);
  }
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new ProviderUnavailable(`${label} returned ${res.status}`);
  return parseModelList(spec, await res.json());
}

/** OpenRouter's spend caps as usage windows. */
export async function openRouterUsage(env: Env, key: string): Promise<UsageLimits> {
  const info = await checkOpenRouterKey(env, key).catch(() => null);
  const now = Date.now();
  if (!info) return { checkedAt: now, windows: [], unavailable: { reason: "probeFailed" } };
  const windows: UsageLimits["windows"] = info.spend.budgets
    .filter((b) => b.limit > 0)
    .map((b, i) => ({ id: `budget-${i}`, kind: "budget" as const, label: `${b.scope || "Key"} budget${b.resetInterval ? ` (${b.resetInterval})` : ""}`, usedPercent: Math.min(100, (b.spend / b.limit) * 100), ...(b.resetsAt && Number.isFinite(Date.parse(b.resetsAt)) ? { resetsAt: Date.parse(b.resetsAt) } : {}) }));
  if (!windows.length && info.limit && info.usage !== null) windows.push({ id: "limit", kind: "budget", label: "Key limit", usedPercent: Math.min(100, (info.usage / info.limit) * 100) });
  return { checkedAt: now, windows };
}

/** The best report for an agent across the account's runners: signed in beats installed beats nothing. */
export function agentStatus(runners: RunnerInfo[], driverId: string): { status: ConnectionStatus; agent: RunnerAgent | null } {
  const rank = (a: RunnerAgent, live: boolean) => (live ? 4 : 0) + (a.auth === "authenticated" ? 2 : 0) + (a.installed ? 1 : 0);
  let best: { a: RunnerAgent; live: boolean } | null = null;
  for (const r of runners) {
    const a = (r.agents ?? []).find((x) => x.id === driverId);
    if (a && (!best || rank(a, r.connected) > rank(best.a, best.live))) best = { a, live: r.connected };
  }
  const now = Date.now();
  if (!best) return { status: { checkedAt: now, installed: null, version: null, auth: "unknown", error: runners.some((r) => r.connected) ? { reason: "not_installed", message: "Not found on your runners." } : null }, agent: null };
  const a = best.a;
  return {
    agent: a,
    status: {
      checkedAt: now,
      installed: a.installed,
      version: a.version,
      // An offline runner's last word is no longer known.
      auth: best.live ? a.auth : "unknown",
      account: a.account ?? null,
      usage: a.usage ?? null,
      ...(a.models ? { models: a.models.length } : {}),
      ...(!a.supported ? { advisory: { kind: "unsupported" as const, message: "Your runner reported this agent, but this version of shipwith doesn't support it yet." } } : {}),
      ...(!best.live ? { error: { reason: "transport_error" as const, message: "No runner with this agent is online." } } : {}),
    },
  };
}

/** A fresh status for a connection, written to its cache. */
export async function checkConnection(env: Env, row: ConnectionRow): Promise<ConnectionStatus> {
  const driverId = joinDriverId(row.driver, row.flavor);
  const now = Date.now();
  let status: ConnectionStatus;
  const spec = await specFor(env, row);
  if (spec) {
    try {
      const ids = await fetchModelIds(spec, row.label);
      status = ids
        ? { checkedAt: now, installed: null, version: null, auth: "authenticated", models: ids.length, ...(spec.driver === "openrouter" ? { usage: await openRouterUsage(env, spec.apiKey) } : {}) }
        : { checkedAt: now, installed: null, version: null, auth: "unauthenticated", error: { reason: "unauthenticated", message: `${row.label} no longer accepts this key.` } };
    } catch (err) {
      const f = classifyFailure({ message: (err as Error).message });
      status = { checkedAt: now, installed: null, version: null, auth: "unknown", error: { reason: f.reason, message: f.message } };
    }
  } else if (runtime.family(driverId) === "agent" || (isFlavor(row.flavor) && FLAVORS[row.flavor].local)) {
    const hub = hubStub(env, row.account_id);
    // Ask the runners to probe again; this answer is their last report, the next arrives as `status`.
    await hub.probeRunners(row.account_id, [driverId]).catch(() => {});
    const { status: s } = agentStatus(await hub.runners(row.account_id), driverId);
    status = { ...s, advisory: s.advisory ?? compatAdvisory(await getCatalog(env), driverId, s.version) };
  } else {
    status = { checkedAt: now, installed: null, version: null, auth: "unauthenticated", error: { reason: "unauthenticated", message: "Add a key to use this connection." } };
  }
  await writeStatus(env, row.id, status);
  return status;
}

/** A connection's models, merged with the catalog. Api connections list live; agents use what their runner reported, else the catalog. */
export async function connectionModels(env: Env, row: ConnectionRow): Promise<Model[] | null> {
  const driverId = joinDriverId(row.driver, row.flavor);
  const spec = await specFor(env, row);
  if (spec) {
    const ids = await fetchModelIds(spec, row.label);
    return ids ? catalogModels(env, driverId, ids) : null;
  }
  const { agent } = agentStatus(await hubStub(env, row.account_id).runners(row.account_id), driverId);
  return catalogModels(env, driverId, agent?.models ?? null, agent?.version ?? null);
}

/**
 * After a runner's hello or status: every installed agent gets a connection (`runner:*`), and every
 * agent connection's cached status follows the runners' reports.
 */
export async function syncAgentConnections(env: Env, accountId: string, runners: RunnerInfo[]): Promise<void> {
  const installed = runners.flatMap((r) => (r.agents ?? []).filter((a) => a.installed && a.supported).map((a) => a.id));
  await ensureAgentConnections(env, accountId, installed);
  const rows = await env.DB.prepare(`SELECT id, driver, flavor FROM connections WHERE account_id = ? AND (host LIKE 'runner:%' OR driver IN ('claude-code', 'codex'))`)
    .bind(accountId)
    .all<{ id: string; driver: string; flavor: string | null }>();
  for (const r of rows.results ?? []) await writeStatus(env, r.id, agentStatus(runners, joinDriverId(r.driver, r.flavor)).status);
}
