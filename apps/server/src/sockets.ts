// Credentials for long-lived connections, kept out of URLs:
// - Socket tickets: a WebSocket can't send headers, so the client trades its bearer token (in a
//   header) for a signed ticket that lives 30 seconds and works once, and connects with that.
// - Runner credentials: each `shipwith runner` machine gets its own secret, scoped to its socket
//   and to uploading artifacts for jobs sent to it. Revoking one doesn't touch anything else.
import { id as newId } from "@shipwith/core";
import { b64url, fromB64url, hmacSha256Hex, randomToken, requireSecret, sha256, timingSafeEqual } from "./crypto";
import type { Env } from "./env";

const enc = new TextEncoder();
const dec = new TextDecoder();

export type SocketClient = "web" | "cli" | "runner";

interface Ticket {
  /** account */
  a: string;
  /** client kind */
  k: SocketClient;
  /** runner id (runner tickets only) */
  r?: string;
  /** expiry (ms) */
  e: number;
  /** nonce: each ticket is accepted once */
  n: string;
}

const TICKET_TTL = 30_000;
const ticketKey = (env: Env) => `socket-ticket:${requireSecret(env)}`;

export async function issueSocketTicket(env: Env, t: { accountId: string; client: SocketClient; runnerId?: string }): Promise<{ ticket: string; expiresAt: number }> {
  const body: Ticket = { a: t.accountId, k: t.client, r: t.runnerId, e: Date.now() + TICKET_TTL, n: randomToken(16) };
  const payload = b64url(enc.encode(JSON.stringify(body)));
  return { ticket: `${payload}.${await hmacSha256Hex(ticketKey(env), payload)}`, expiresAt: body.e };
}

/** Verifies and burns a ticket. Null if forged, expired, the wrong kind, or already used. */
export async function redeemSocketTicket(env: Env, ticket: string | undefined, kinds: SocketClient[]): Promise<{ accountId: string; client: SocketClient; runnerId?: string } | null> {
  const [payload, sig] = (ticket ?? "").split(".");
  if (!payload || !sig || !timingSafeEqual(await hmacSha256Hex(ticketKey(env), payload), sig)) return null;
  let t: Ticket;
  try {
    t = JSON.parse(dec.decode(fromB64url(payload))) as Ticket;
  } catch {
    return null;
  }
  if (t.e < Date.now() || !kinds.includes(t.k)) return null;
  // Single use: the first connect inserts the nonce; a replay conflicts.
  const res = await env.DB.prepare(`INSERT OR IGNORE INTO socket_tickets_used (nonce, expires_at) VALUES (?, ?)`).bind(t.n, t.e).run();
  if (!res.meta.changes) return null;
  return { accountId: t.a, client: t.k, runnerId: t.r };
}

// ------------------------------------------------------------- runners

export interface RunnerCredential {
  id: string;
  account_id: string;
  name: string;
  platform: string;
  created_at: number;
  last_seen_at: number | null;
  revoked_at: number | null;
}

/** A new runner identity for this machine: the id is ours, and the secret is shown once. */
export async function registerRunner(env: Env, accountId: string, name: string, platform: string): Promise<{ runnerId: string; secret: string }> {
  const runnerId = newId("rnr");
  const secret = `rns_${randomToken(32)}`;
  await env.DB.prepare(`INSERT INTO runner_credentials (id, account_id, name, platform, secret_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(runnerId, accountId, name.slice(0, 80), platform.slice(0, 40), await sha256(secret), Date.now())
    .run();
  return { runnerId, secret };
}

/** The runner a secret belongs to, unless it was revoked. */
export async function runnerForSecret(env: Env, secret: string | null | undefined): Promise<{ accountId: string; runnerId: string } | null> {
  if (!secret?.startsWith("rns_")) return null;
  const row = await env.DB.prepare(
    `SELECT r.id, r.account_id FROM runner_credentials r JOIN accounts a ON a.id = r.account_id WHERE r.secret_hash = ? AND r.revoked_at IS NULL`,
  )
    .bind(await sha256(secret))
    .first<{ id: string; account_id: string }>();
  if (!row) return null;
  await env.DB.prepare(`UPDATE runner_credentials SET last_seen_at = ? WHERE id = ?`).bind(Date.now(), row.id).run();
  return { accountId: row.account_id, runnerId: row.id };
}

export async function revokeRunner(env: Env, accountId: string, runnerId: string): Promise<boolean> {
  const res = await env.DB.prepare(`UPDATE runner_credentials SET revoked_at = ? WHERE id = ? AND account_id = ? AND revoked_at IS NULL`).bind(Date.now(), runnerId, accountId).run();
  return !!res.meta.changes;
}

// ------------------------------------------------------------- tokens (Settings → Developer)

/** A token's public id: the first 12 characters of its hash (the hash itself is never secret). */
const tokenId = (hash: string) => hash.slice(0, 12);

export async function listTokens(env: Env, accountId: string): Promise<{ id: string; kind: string; label: string; createdAt: number; expiresAt: number | null; lastUsedAt: number | null }[]> {
  const rows = await env.DB.prepare(`SELECT hash, kind, label, created_at, expires_at, last_used_at FROM tokens WHERE account_id = ? AND (expires_at IS NULL OR expires_at > ?) ORDER BY created_at DESC`)
    .bind(accountId, Date.now())
    .all<{ hash: string; kind: string; label: string; created_at: number; expires_at: number | null; last_used_at: number | null }>();
  return (rows.results ?? []).map((r) => ({ id: tokenId(r.hash), kind: r.kind, label: r.label, createdAt: r.created_at, expiresAt: r.expires_at, lastUsedAt: r.last_used_at }));
}

export async function revokeTokenById(env: Env, accountId: string, id: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{12}$/.test(id)) return false;
  const res = await env.DB.prepare(`DELETE FROM tokens WHERE account_id = ? AND substr(hash, 1, 12) = ?`).bind(accountId, id).run();
  return !!res.meta.changes;
}
