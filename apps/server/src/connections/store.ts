// Connections in D1: CRUD, encryption (each row's secrets under its own AAD), the public metadata
// shown in lists, and the status cache. An account's old "openrouter" / "llm:<provider>"
// connectors rows are migrated here lazily on first read, under the same deterministic ids the
// backfill script uses, so the two paths converge and never duplicate.
import { defaultRuntime, joinDriverId, LEGACY_PROVIDERS, splitDriverId, type ApiProviderId, type ConnectionStatus, type DriverFamily } from "@shipwith/core";
import { decryptJson, encryptJson, sha256 } from "../crypto";
import type { Env } from "../env";

export interface ConnectionRow {
  id: string;
  account_id: string;
  driver: string;
  flavor: string | null;
  label: string;
  color: string | null;
  host: string;
  config_enc: string | null;
  public: string;
  status: string | null;
  continuation_key: string | null;
  disabled: number;
  created_at: number;
  updated_at: number;
}

/** The secret part, encrypted at rest. */
export interface ConnectionConfig {
  apiKey?: string;
  baseUrl?: string;
  env?: Record<string, string>;
  binaryPath?: string;
}

/** Shown in lists; never a secret. */
export interface ConnectionPublic {
  last4?: string;
  /** A proxy's or server's host. */
  host?: string;
  source?: "paste" | "oauth" | "backfill" | "runner";
  /** The connectors row this came from (or stands in for), so it's never migrated twice. */
  legacyKind?: string;
  /** OpenRouter: the key's own label. */
  keyLabel?: string | null;
}

/** What the API returns: no secrets. */
export interface ConnectionView {
  id: string;
  /** `driver` or `driver:flavor`. */
  driverId: string;
  driver: string;
  flavor: string | null;
  family: DriverFamily | null;
  /** False when this server version doesn't know the driver (a newer runner reported it). */
  supported: boolean;
  label: string;
  color: string | null;
  host: string;
  /** Where its driver can run ("server", "runner", "computer"), for the host picker. */
  hosts: string[];
  /** The CLI's own sign-out, for agents that have one. */
  logout: string | null;
  disabled: boolean;
  public: ConnectionPublic;
  status: ConnectionStatus | null;
  createdAt: number;
  updatedAt: number;
}

const runtime = defaultRuntime();
const CROCKFORD = "0123456789abcdefghjkmnpqrstvwxyz";
export const CONNECTION_ID = /^con_[0-9a-hjkmnp-tv-z]{10}$/;
const aad = (id: string) => `connection:${id}`;

const base32 = (bytes: Uint8Array) => [...bytes.slice(0, 10)].map((b) => CROCKFORD[b % 32]).join("");

export function newConnectionId(): string {
  const a = new Uint8Array(10);
  crypto.getRandomValues(a);
  return `con_${base32(a)}`;
}

/** The id an old connectors row migrates to: the same for the lazy path and the backfill script. */
export async function legacyConnectionId(accountId: string, kind: string): Promise<string> {
  const hex = await sha256(`${accountId}:${kind}`);
  return `con_${base32(new Uint8Array(hex.match(/../g)!.map((h) => parseInt(h, 16))))}`;
}

const parse = <T>(s: string | null, fallback: T): T => {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};

export function toView(r: ConnectionRow): ConnectionView {
  const driverId = joinDriverId(r.driver, r.flavor);
  const info = runtime.get(driverId);
  return {
    id: r.id,
    driverId,
    driver: r.driver,
    flavor: r.flavor,
    family: runtime.family(driverId),
    supported: runtime.isKnown(driverId),
    label: r.label,
    color: r.color,
    host: r.host,
    hosts: info ? [...info.hosts] : [],
    logout: info?.family === "agent" ? (info.login?.logout ?? null) : null,
    disabled: !!r.disabled,
    public: parse<ConnectionPublic>(r.public, {}),
    status: parse<ConnectionStatus | null>(r.status, null),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function readConfig(env: Env, r: ConnectionRow): Promise<ConnectionConfig> {
  return r.config_enc ? decryptJson<ConnectionConfig>(env.ENCRYPTION_KEY, r.config_enc, aad(r.id)) : {};
}

export const encryptConfig = (env: Env, id: string, config: ConnectionConfig) => encryptJson(env.ENCRYPTION_KEY, config, aad(id));

// ---------------------------------------------------------------- the old connectors rows

/** The driver and flavor an old connectors kind ("openrouter", "llm:anthropic") becomes. */
export function legacyKindDriver(kind: string): { driver: string; flavor: string | null; provider: ApiProviderId } | null {
  const p = (kind === "openrouter" ? "openrouter" : kind.startsWith("llm:") ? kind.slice(4) : null) as ApiProviderId | null;
  if (!p || !(p in LEGACY_PROVIDERS)) return null;
  return { ...LEGACY_PROVIDERS[p], provider: p };
}

export const legacyKind = (p: ApiProviderId) => (p === "openrouter" ? "openrouter" : `llm:${p}`);

const LEGACY_LABELS: Record<ApiProviderId, string> = { openrouter: "OpenRouter", anthropic: "Anthropic", openai: "OpenAI", xai: "xAI", litellm: "LiteLLM" };

/** Copies the account's not-yet-migrated connectors rows into connections. Idempotent and race-safe (INSERT OR IGNORE on a derived id). */
export async function migrateLegacy(env: Env, accountId: string): Promise<number> {
  const rows = await env.DB.prepare(
    `SELECT c.kind, c.config_enc, c.public, c.created_at FROM connectors c
     WHERE c.account_id = ? AND (c.kind = 'openrouter' OR c.kind LIKE 'llm:%')
       AND NOT EXISTS (SELECT 1 FROM connections n WHERE n.account_id = c.account_id AND json_extract(n.public, '$.legacyKind') = c.kind)`,
  )
    .bind(accountId)
    .all<{ kind: string; config_enc: string; public: string; created_at: number }>();
  let n = 0;
  for (const r of rows.results ?? []) {
    const d = legacyKindDriver(r.kind);
    if (!d) continue;
    let old: { key?: string; baseUrl?: string };
    try {
      old = await decryptJson(env.ENCRYPTION_KEY, r.config_enc);
    } catch {
      continue; // unreadable (another key): leave it, the backfill script reports it
    }
    if (!old.key) continue;
    const id = await legacyConnectionId(accountId, r.kind);
    const pub = parse<Record<string, unknown>>(r.public, {});
    const p: ConnectionPublic = { last4: old.key.slice(-4), source: "backfill", legacyKind: r.kind, ...(typeof pub.host === "string" ? { host: pub.host } : {}), ...(typeof pub.label === "string" ? { keyLabel: pub.label } : {}) };
    const config: ConnectionConfig = { apiKey: old.key, ...(old.baseUrl ? { baseUrl: old.baseUrl } : {}) };
    const res = await env.DB.prepare(
      `INSERT OR IGNORE INTO connections (id, account_id, driver, flavor, label, host, config_enc, public, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'any', ?, ?, ?, ?)`,
    )
      .bind(id, accountId, d.driver, d.flavor, LEGACY_LABELS[d.provider], await encryptConfig(env, id, config), JSON.stringify(p), r.created_at, Date.now())
      .run();
    n += res.meta.changes ?? 0;
  }
  return n;
}

// ---------------------------------------------------------------- CRUD

export async function listConnections(env: Env, accountId: string): Promise<ConnectionRow[]> {
  await migrateLegacy(env, accountId);
  const rows = await env.DB.prepare(`SELECT * FROM connections WHERE account_id = ? ORDER BY created_at, id`).bind(accountId).all<ConnectionRow>();
  return rows.results ?? [];
}

export async function getConnection(env: Env, accountId: string, id: string): Promise<ConnectionRow | null> {
  if (!CONNECTION_ID.test(id)) return null;
  return env.DB.prepare(`SELECT * FROM connections WHERE id = ? AND account_id = ?`).bind(id, accountId).first<ConnectionRow>();
}

/** The connection an old provider name means: the oldest enabled one of its driver and flavor. */
export async function connectionForProvider(env: Env, accountId: string, provider: ApiProviderId): Promise<ConnectionRow | null> {
  await migrateLegacy(env, accountId);
  const d = LEGACY_PROVIDERS[provider];
  return env.DB.prepare(`SELECT * FROM connections WHERE account_id = ? AND driver = ? AND IFNULL(flavor, '') = ? AND disabled = 0 ORDER BY created_at, id LIMIT 1`)
    .bind(accountId, d.driver, d.flavor ?? "")
    .first<ConnectionRow>();
}

export interface NewConnection {
  driver: string;
  flavor?: string | null;
  label: string;
  host?: string;
  color?: string | null;
  config?: ConnectionConfig;
  public?: ConnectionPublic;
  status?: ConnectionStatus | null;
  id?: string;
  /** With a derived id: a concurrent insert of the same row is a no-op, not an error. */
  ignoreConflict?: boolean;
}

export async function insertConnection(env: Env, accountId: string, c: NewConnection): Promise<ConnectionRow> {
  const id = c.id ?? newConnectionId();
  const now = Date.now();
  const row: ConnectionRow = {
    id,
    account_id: accountId,
    driver: c.driver,
    flavor: c.flavor ?? null,
    label: c.label.slice(0, 80),
    color: c.color ?? null,
    host: c.host ?? "any",
    config_enc: c.config ? await encryptConfig(env, id, c.config) : null,
    public: JSON.stringify(c.public ?? {}),
    status: c.status ? JSON.stringify(c.status) : null,
    continuation_key: null,
    disabled: 0,
    created_at: now,
    updated_at: now,
  };
  await env.DB.prepare(
    `INSERT ${c.ignoreConflict ? "OR IGNORE " : ""}INTO connections (id, account_id, driver, flavor, label, color, host, config_enc, public, status, disabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  )
    .bind(row.id, accountId, row.driver, row.flavor, row.label, row.color, row.host, row.config_enc, row.public, row.status, now, now)
    .run();
  return row;
}

export interface ConnectionPatch {
  label?: string;
  color?: string | null;
  disabled?: boolean;
  host?: string;
  config?: ConnectionConfig;
  public?: ConnectionPublic;
  status?: ConnectionStatus | null;
}

export async function updateConnection(env: Env, row: ConnectionRow, patch: ConnectionPatch): Promise<ConnectionRow> {
  const next: ConnectionRow = {
    ...row,
    ...(patch.label !== undefined ? { label: patch.label.slice(0, 80) } : {}),
    ...(patch.color !== undefined ? { color: patch.color } : {}),
    ...(patch.disabled !== undefined ? { disabled: patch.disabled ? 1 : 0 } : {}),
    ...(patch.host !== undefined ? { host: patch.host } : {}),
    ...(patch.config !== undefined ? { config_enc: await encryptConfig(env, row.id, patch.config) } : {}),
    ...(patch.public !== undefined ? { public: JSON.stringify(patch.public) } : {}),
    ...(patch.status !== undefined ? { status: patch.status ? JSON.stringify(patch.status) : null } : {}),
    updated_at: Date.now(),
  };
  await env.DB.prepare(`UPDATE connections SET label = ?, color = ?, disabled = ?, host = ?, config_enc = ?, public = ?, status = ?, updated_at = ? WHERE id = ? AND account_id = ?`)
    .bind(next.label, next.color, next.disabled, next.host, next.config_enc, next.public, next.status, next.updated_at, row.id, row.account_id)
    .run();
  return next;
}

/** Writes the cached status (after a check, or a runner's report). */
export async function writeStatus(env: Env, id: string, status: ConnectionStatus): Promise<void> {
  await env.DB.prepare(`UPDATE connections SET status = ?, updated_at = ? WHERE id = ?`).bind(JSON.stringify(status), Date.now(), id).run();
}

/** The roles whose chains name this connection (a connection in use can't be deleted). */
export async function rolesUsing(env: Env, accountId: string, id: string): Promise<{ role: string; projectId: string | null }[]> {
  const rows = await env.DB.prepare(`SELECT role, project_id FROM roles WHERE account_id = ? AND chain LIKE ?`).bind(accountId, `%"${id}"%`).all<{ role: string; project_id: string }>();
  return (rows.results ?? []).map((r) => ({ role: r.role, projectId: r.project_id || null }));
}

/** Deletes it, its cooldowns and flows, and the old connectors row it stands in for (so it isn't migrated back). */
export async function deleteConnection(env: Env, row: ConnectionRow): Promise<void> {
  const legacy = parse<ConnectionPublic>(row.public, {}).legacyKind;
  const stmts = [
    env.DB.prepare(`DELETE FROM connections WHERE id = ? AND account_id = ?`).bind(row.id, row.account_id),
    env.DB.prepare(`DELETE FROM connection_cooldowns WHERE connection_id = ?`).bind(row.id),
    env.DB.prepare(`DELETE FROM auth_flows WHERE connection_id = ?`).bind(row.id),
  ];
  if (legacy) stmts.push(env.DB.prepare(`DELETE FROM connectors WHERE account_id = ? AND kind = ?`).bind(row.account_id, legacy));
  await env.DB.batch(stmts);
}

// ---------------------------------------------------------------- agents reported by runners

const AGENT_LABELS: Record<string, string> = { "openai-compatible:ollama": "Ollama", "openai-compatible:lmstudio": "LM Studio" };

/** A runner-reported agent's connection label: CLIs that sign in with their own account, and local model servers. */
function agentLabel(id: string): string | null {
  const d = runtime.get(id);
  return AGENT_LABELS[id] ?? (d?.family === "agent" && d.subscriptionLogin ? d.label : null);
}

/**
 * A runner reported these agents installed: each one the account has no connection for yet gets
 * one on any runner (`runner:*`). Its status comes from the runners' reports.
 */
export async function ensureAgentConnections(env: Env, accountId: string, ids: string[]): Promise<ConnectionRow[]> {
  const wanted = [...new Set(ids)].filter((id) => agentLabel(id) !== null);
  if (!wanted.length) return [];
  const have = await env.DB.prepare(`SELECT driver, flavor FROM connections WHERE account_id = ?`).bind(accountId).all<{ driver: string; flavor: string | null }>();
  const existing = new Set((have.results ?? []).map((r) => joinDriverId(r.driver, r.flavor)));
  const made: ConnectionRow[] = [];
  for (const id of wanted) {
    if (existing.has(id)) continue;
    const { driver, flavor } = splitDriverId(id);
    made.push(await insertConnection(env, accountId, { id: await legacyConnectionId(accountId, `runner:${id}`), ignoreConflict: true, driver, flavor, label: agentLabel(id)!, host: "runner:*", public: { source: "runner" } }));
  }
  return made;
}
