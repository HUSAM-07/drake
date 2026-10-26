import { decryptJson, encryptJson } from "../crypto";
import type { Env } from "../env";

export interface LinkRow {
  id: string;
  account_id: string;
  kind: string;
  external_id: string;
  label: string;
  active_bot_id: string | null;
  proactive: number;
  created_at: number;
}

export async function getConnector<T>(env: Env, accountId: string, kind: string): Promise<{ config: T; public: Record<string, unknown> } | null> {
  const row = await env.DB.prepare(`SELECT config_enc, public FROM connectors WHERE account_id = ? AND kind = ?`).bind(accountId, kind).first<{ config_enc: string; public: string }>();
  if (!row) return null;
  return { config: await decryptJson<T>(env.ENCRYPTION_KEY, row.config_enc), public: JSON.parse(row.public) };
}

export async function putConnector(env: Env, accountId: string, kind: string, config: unknown, pub: Record<string, unknown>): Promise<void> {
  const enc = await encryptJson(env.ENCRYPTION_KEY, config);
  await env.DB.prepare(
    `INSERT INTO connectors (account_id, kind, config_enc, public, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(account_id, kind) DO UPDATE SET config_enc = excluded.config_enc, public = excluded.public`,
  )
    .bind(accountId, kind, enc, JSON.stringify(pub), Date.now())
    .run();
}

export async function linkFor(env: Env, accountId: string, kind: string, externalId: string): Promise<LinkRow | null> {
  return env.DB.prepare(`SELECT * FROM links WHERE account_id = ? AND kind = ? AND external_id = ?`).bind(accountId, kind, externalId).first<LinkRow>();
}

/** The bot a linked conversation talks to: its explicit choice, else the first pinned/oldest bot. */
export async function resolveLinkBot(env: Env, accountId: string, link: Pick<LinkRow, "active_bot_id"> | null) {
  if (link?.active_bot_id) {
    const b = await env.DB.prepare(`SELECT id, handle, name, emoji FROM bots WHERE id = ? AND account_id = ?`).bind(link.active_bot_id, accountId).first<{ id: string; handle: string; name: string; emoji: string }>();
    if (b) return b;
  }
  return env.DB.prepare(`SELECT id, handle, name, emoji FROM bots WHERE account_id = ? AND hidden = 0 ORDER BY pinned DESC, created_at LIMIT 1`)
    .bind(accountId)
    .first<{ id: string; handle: string; name: string; emoji: string }>();
}

/** Returns true the first time a key is seen (webhook retry dedupe). */
export async function firstSeen(env: Env, key: string): Promise<boolean> {
  const r = await env.DB.prepare(`INSERT OR IGNORE INTO inbound_seen (key, created_at) VALUES (?, ?)`).bind(key, Date.now()).run();
  return (r.meta.changes ?? 0) > 0;
}

/**
 * Handles an inbound event exactly once: claims its key, does the work, and releases the claim if
 * the work fails, so the provider's retry is processed instead of being dropped as a duplicate.
 */
export async function once(env: Env, key: string, work: () => Promise<unknown>): Promise<"done" | "duplicate"> {
  if (!(await firstSeen(env, key))) return "duplicate";
  try {
    await work();
    return "done";
  } catch (err) {
    await env.DB.prepare(`DELETE FROM inbound_seen WHERE key = ?`).bind(key).run();
    throw err;
  }
}
