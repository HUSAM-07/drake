// From a selection to a working client: resolveLLM(connection + model), the coding agent's
// connection (no more OpenRouter hard-wire), and resolveRole (a role's chain, which links are
// usable now and why the others aren't). Calls are priced from OpenRouter's published rates where
// the provider doesn't report a cost, or from the catalog.
import {
  catalogueId,
  createApiLLM,
  DEFAULT_POLICY,
  defaultChain,
  explainChain,
  isApiDriver,
  isFlavor,
  isRole,
  joinDriverId,
  legacyProviderFor,
  PROVIDERS,
  priceUsage,
  type ApiLlmSpec,
  type ApiProviderId,
  type ChatRequest,
  type ConnectionStatus,
  type Cooldown,
  type JobLlm,
  type LinkState,
  type LinkView,
  type LLM,
  type ModelSelection,
  type Price,
  type ProjectAgent,
  type RoleId,
  type RolePolicy,
} from "@shipwith/core";
import type { Env } from "../env";
import { resolveOpenRouterKey } from "../connectors/openrouter";
import { getCatalog, defaultModelFor } from "./catalog";
import { getConnection, listConnections, readConfig, type ConnectionConfig, type ConnectionRow } from "./store";

export const hubStub = (env: Env, accountId: string) => env.HUB.get(env.HUB.idFromName(accountId));

/** Each api driver's base URL in this deployment; the *_API_BASE vars point tests at the fixture. */
export function envBase(env: Env, driver: string, flavor: string | null): string | undefined {
  if (driver === "openrouter") return env.OPENROUTER_BASE_URL;
  if (driver === "anthropic") return env.ANTHROPIC_API_BASE;
  if (flavor === "openai") return env.OPENAI_API_BASE;
  if (flavor === "xai") return env.XAI_API_BASE;
  return undefined;
}

/** The client spec for an api connection with this config, or null when it isn't one (or lacks a key it needs). */
export function specFromConfig(env: Env, row: Pick<ConnectionRow, "driver" | "flavor">, config: ConnectionConfig): ApiLlmSpec | null {
  if (!isApiDriver(row.driver)) return null;
  if (row.driver === "openai-compatible" && !isFlavor(row.flavor)) return null;
  const local = row.flavor === "ollama" || row.flavor === "lmstudio";
  if (!config.apiKey && !local) return null;
  return { driver: row.driver, flavor: isFlavor(row.flavor) ? row.flavor : null, apiKey: config.apiKey ?? "", baseUrl: config.baseUrl ?? envBase(env, row.driver, row.flavor) ?? null };
}

export async function specFor(env: Env, row: ConnectionRow): Promise<ApiLlmSpec | null> {
  return isApiDriver(row.driver) ? specFromConfig(env, row, await readConfig(env, row)) : null;
}

// ---------------------------------------------------------------- pricing

// OpenRouter publishes every model's per-token rates; direct providers don't report a call's cost,
// so their calls are priced from those rates. Cached per isolate for an hour.
let rates: { at: number; byId: Map<string, Price> } | null = null;

async function priceFor(env: Env, id: string): Promise<Price | null> {
  if (!rates || Date.now() - rates.at > 3_600_000) {
    try {
      const res = await fetch(`${env.OPENROUTER_BASE_URL.replace(/\/$/, "")}/models`, { signal: AbortSignal.timeout(10_000) });
      const json = (await res.json()) as { data?: { id: string; pricing?: { prompt?: string; completion?: string; input_cache_read?: string } }[] };
      const byId = new Map<string, Price>();
      for (const m of json.data ?? []) {
        const prompt = Number(m.pricing?.prompt);
        const completion = Number(m.pricing?.completion);
        if (Number.isFinite(prompt) && Number.isFinite(completion)) byId.set(m.id, { prompt, completion, ...(m.pricing?.input_cache_read ? { cacheRead: Number(m.pricing.input_cache_read) } : {}) });
      }
      rates = { at: Date.now(), byId };
    } catch {
      rates = { at: Date.now() - 3_000_000, byId: rates?.byId ?? new Map() }; // retry in ten minutes
    }
  }
  return rates.byId.get(id) ?? null;
}

/** The catalog's API-equivalent price for a model, as per-token rates. */
async function catalogPrice(env: Env, driverId: string, model: string): Promise<Price | null> {
  const p = (await getCatalog(env)).drivers[driverId]?.models.find((m) => m.id === model)?.price;
  return p ? { prompt: p.inPerM / 1e6, completion: p.outPerM / 1e6, ...(p.cachedInPerM !== undefined ? { cacheRead: p.cachedInPerM / 1e6 } : {}) } : null;
}

/** A client whose calls carry a cost: OpenRouter reports its own; others are priced from OpenRouter's rates, else the catalog's. */
export function priced(env: Env, spec: Pick<ApiLlmSpec, "driver" | "flavor">, llm: LLM): LLM {
  if (spec.driver === "openrouter") return llm;
  const provider = legacyProviderFor(spec.driver, spec.flavor);
  const driverId = joinDriverId(spec.driver, spec.flavor);
  const price = async (model: string) => {
    const id = provider ? catalogueId(provider, model) : null;
    return (id ? await priceFor(env, id).catch(() => null) : null) ?? (await catalogPrice(env, driverId, model).catch(() => null));
  };
  const out: LLM = {
    async chat(req: ChatRequest) {
      const res = await llm.chat(req);
      const p = await price(req.model);
      return p ? { ...res, usage: { ...res.usage, cost: priceUsage(res.usage, p) } } : res;
    },
  };
  if (llm.stream) {
    const stream = llm.stream.bind(llm);
    out.stream = async function* (req, signal) {
      for await (const d of stream(req, signal)) {
        if (d.type === "usage") {
          const p = await price(req.model);
          yield p ? { ...d, usage: { ...d.usage, cost: priceUsage(d.usage, p) } } : d;
        } else yield d;
      }
    };
  }
  return out;
}

// ---------------------------------------------------------------- selections

/** The model a connection uses when the selection names none. */
export async function defaultModel(env: Env, row: Pick<ConnectionRow, "driver" | "flavor">, tier: "strong" | "fast" = "strong"): Promise<string | null> {
  if (row.driver === "openrouter") return tier === "fast" ? env.FAST_MODEL : env.DEFAULT_MODEL;
  const legacy = legacyProviderFor(row.driver, row.flavor);
  const fromProvider = legacy ? PROVIDERS[legacy].models?.[tier === "fast" ? "fast" : "main"] : null;
  return fromProvider ?? (await defaultModelFor(env, joinDriverId(row.driver, row.flavor), tier));
}

export interface ResolvedLLM {
  llm: LLM;
  spec: ApiLlmSpec;
  model: string;
  connection: ConnectionRow;
}

/** A ready, priced client for a selection; null when the connection is gone, disabled, not an api one, or has no key. */
export async function resolveLLM(env: Env, accountId: string, selection: Pick<ModelSelection, "connectionId"> & { model?: string | null }): Promise<ResolvedLLM | null> {
  const row = await getConnection(env, accountId, selection.connectionId);
  if (!row || row.disabled) return null;
  const spec = await specFor(env, row);
  if (!spec) return null;
  const model = selection.model || (await defaultModel(env, row));
  if (!model) return null;
  return { llm: priced(env, spec, createApiLLM(spec, { appUrl: env.PUBLIC_URL })), spec, model, connection: row };
}

/**
 * The api connection and model the shipwith agent (and spec quick edits) run on for a project:
 * the agent's connection when it names one; else OpenRouter (the account's key, or the shared key
 * where allowed) on the agent's model; else the account's first api connection on its default model.
 */
export async function resolveCodingLLM(env: Env, accountId: string, agent: Pick<ProjectAgent, "model"> & { connectionId?: string | null }): Promise<{ llm: LLM; job: JobLlm; label: string } | null> {
  if (agent.connectionId) {
    const r = await resolveLLM(env, accountId, { connectionId: agent.connectionId, model: agent.model });
    return r ? { llm: r.llm, job: jobLlm(r.spec, r.model), label: r.connection.label } : null;
  }
  const conns = (await listConnections(env, accountId)).filter((c) => !c.disabled && isApiDriver(c.driver));
  const or = conns.find((c) => c.driver === "openrouter");
  const orKey = or ? null : await resolveOpenRouterKey(env, accountId);
  if (or || orKey) {
    const r = or ? await resolveLLM(env, accountId, { connectionId: or.id, model: agent.model || env.DEFAULT_MODEL }) : null;
    if (r) return { llm: r.llm, job: jobLlm(r.spec, r.model), label: r.connection.label };
    if (orKey) {
      const spec: ApiLlmSpec = { driver: "openrouter", apiKey: orKey, baseUrl: env.OPENROUTER_BASE_URL };
      const model = agent.model || env.DEFAULT_MODEL;
      return { llm: createApiLLM(spec, { appUrl: env.PUBLIC_URL }), job: jobLlm(spec, model), label: "OpenRouter" };
    }
  }
  for (const c of conns) {
    // The agent's model is an OpenRouter id ("anthropic/…"); another provider gets its own default.
    const r = await resolveLLM(env, accountId, { connectionId: c.id, model: agent.model && !agent.model.includes("/") ? agent.model : null });
    if (r) return { llm: r.llm, job: jobLlm(r.spec, r.model), label: r.connection.label };
  }
  return null;
}

/** What a coding job carries for the shipwith driver. OpenRouter jobs leave `driver` unset so runners before protocol 4 still run them. */
export function jobLlm(spec: ApiLlmSpec, model: string): JobLlm {
  const base = { apiKey: spec.apiKey, baseUrl: spec.baseUrl ?? "", model };
  return spec.driver === "openrouter" ? { ...base, baseUrl: spec.baseUrl ?? "https://openrouter.ai/api/v1" } : { ...base, driver: spec.driver, flavor: spec.flavor ?? null };
}

/** The legacy provider's connection as a selection, for code still keyed by provider name. */
export const isLegacyProvider = (p: string): p is ApiProviderId => p in PROVIDERS;

/** A selection from a request body, trimmed and capped; null when it isn't one. Ownership is the caller's check. */
export function cleanSelection(raw: unknown): ModelSelection | null {
  const l = raw as Partial<ModelSelection> | null;
  if (!l || typeof l.connectionId !== "string" || typeof l.model !== "string" || !l.model.trim() || l.model.length > 200) return null;
  const options = Array.isArray(l.options) ? l.options.filter((o) => o && typeof o.id === "string" && (typeof o.value === "string" || typeof o.value === "boolean")).slice(0, 8) : undefined;
  return { connectionId: l.connectionId, model: l.model.trim(), ...(options?.length ? { options } : {}) };
}

/**
 * Checks a bot's selection: one of the account's connections that can answer chat (an api
 * connection, or Claude Code on the user's plan), and the `provider` name to mirror it under.
 */
export async function botSelection(env: Env, accountId: string, raw: unknown): Promise<{ selection: ModelSelection; provider: string | null } | { error: string; detail: string }> {
  const selection = cleanSelection(raw);
  if (!selection) return { error: "bad_selection", detail: "Pick a connection and a model." };
  const row = await getConnection(env, accountId, selection.connectionId);
  if (!row) return { error: "bad_selection", detail: "That connection isn't one of yours." };
  if (row.driver === "claude-code") return { selection, provider: "claude-code" };
  if (!isApiDriver(row.driver)) return { error: "agent_chat_unsupported", detail: `Chat runs on an API connection or Claude Code for now, not ${row.label}.` };
  return { selection, provider: legacyProviderFor(row.driver, row.flavor) };
}

// ---------------------------------------------------------------- roles

export interface EffectiveRole {
  role: RoleId;
  chain: ModelSelection[];
  policy: RolePolicy;
  source: "project" | "account" | "default";
  links: LinkView[];
}

export async function activeCooldowns(env: Env, ids: string[], now = Date.now()): Promise<Cooldown[]> {
  if (!ids.length) return [];
  const rows = await env.DB.prepare(`SELECT connection_id, model, until, reason FROM connection_cooldowns WHERE until > ? AND connection_id IN (${ids.map(() => "?").join(",")})`)
    .bind(now, ...ids)
    .all<{ connection_id: string; model: string; until: number; reason: string | null }>();
  return (rows.results ?? []).map((r) => ({ connectionId: r.connection_id, ...(r.model ? { model: r.model } : {}), until: r.until, ...(r.reason ? { reason: r.reason } : {}) }));
}

/** Persists a run's cooldowns so every other run skips the link until it resets. */
export async function recordCooldowns(env: Env, cooldowns: Cooldown[]): Promise<void> {
  if (!cooldowns.length) return;
  await env.DB.batch(
    cooldowns.map((c) =>
      env.DB.prepare(`INSERT INTO connection_cooldowns (connection_id, model, until, reason) VALUES (?, ?, ?, ?) ON CONFLICT(connection_id, model) DO UPDATE SET until = MAX(until, excluded.until), reason = excluded.reason`).bind(
        c.connectionId,
        c.model ?? "",
        c.until,
        c.reason ?? null,
      ),
    ),
  );
}

/** What resolveRole knows about a connection: enabled, signed in (never guessed), and whether its host can take work now. */
export function linkState(row: ConnectionRow, runnersOnline: boolean): LinkState {
  const status = row.status ? (JSON.parse(row.status) as ConnectionStatus) : null;
  const onRunner = row.host.startsWith("runner:") || row.flavor === "ollama" || row.flavor === "lmstudio";
  return { disabled: !!row.disabled, auth: status?.auth ?? "unknown", online: onRunner ? runnersOnline : true };
}

export function parseRoleRow(r: { chain: string; policy: string }): { chain: ModelSelection[]; policy: RolePolicy } {
  let chain: ModelSelection[] = [];
  let policy: RolePolicy = DEFAULT_POLICY;
  try {
    const c = JSON.parse(r.chain);
    if (Array.isArray(c)) chain = c.filter((l) => l && typeof l.connectionId === "string" && typeof l.model === "string");
  } catch {
    chain = [];
  }
  try {
    policy = { ...DEFAULT_POLICY, ...JSON.parse(r.policy || "{}") };
  } catch {
    policy = DEFAULT_POLICY;
  }
  return { chain, policy };
}

/** A role's effective chain (project, else account, else a default from the account's connections) and which links are usable now. */
export async function resolveRole(env: Env, accountId: string, projectId: string | null, role: RoleId): Promise<EffectiveRole> {
  if (!isRole(role)) throw new Error(`Unknown role ${role}`);
  const rows = await env.DB.prepare(`SELECT project_id, chain, policy FROM roles WHERE account_id = ? AND role = ? AND project_id IN (?, '')`)
    .bind(accountId, role, projectId ?? "")
    .all<{ project_id: string; chain: string; policy: string }>();
  const own = (rows.results ?? []).find((r) => projectId && r.project_id === projectId) ?? (rows.results ?? []).find((r) => r.project_id === "");
  const conns = await listConnections(env, accountId);
  let source: EffectiveRole["source"] = own ? (own.project_id ? "project" : "account") : "default";
  let { chain, policy } = own ? parseRoleRow(own) : { chain: [] as ModelSelection[], policy: DEFAULT_POLICY };
  if (!own) {
    const summaries = await Promise.all(
      conns
        .filter((c) => !c.disabled)
        .map(async (c) => ({ id: c.id, family: (isApiDriver(c.driver) ? "api" : "agent") as "api" | "agent", driver: c.driver, defaultModel: await defaultModel(env, c), fastModel: await defaultModel(env, c, "fast") })),
    );
    chain = defaultChain(role, summaries);
    source = "default";
  }
  const online = (await hubStub(env, accountId).runners(accountId)).some((r) => r.connected);
  const byId = new Map(conns.map((c) => [c.id, c]));
  const cooldowns = await activeCooldowns(env, chain.map((l) => l.connectionId));
  const links = explainChain(chain, { state: (id) => (byId.has(id) ? linkState(byId.get(id)!, online) : null), cooldowns, now: Date.now() });
  return { role, chain, policy, source, links };
}
