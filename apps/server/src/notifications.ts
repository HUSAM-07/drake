// Notification center: a persisted feed of what agents did while you weren't looking. Producers
// call notify() (approvals, proactive messages, routine and background runs, board tasks, the
// coding pipeline); each insert is pushed to open web clients as `notification.created`, and
// emailed when the account turned email on for its category (email.ts).
import { id as newId, type Notification, type NotificationCategory, type NotificationKind, type ServerEvent } from "@shipwith/core";
import { emailNotice } from "./email";
import type { Env } from "./env";

export interface NotifyInput {
  /** Set by durable callers (the bot's outbox) so a retried delivery is a no-op, not a duplicate. */
  id?: string;
  botId?: string | null;
  kind: NotificationKind;
  /** Defaults from the kind: approvals, failures and reviews need you; routines are scheduled. */
  category?: NotificationCategory;
  title: string;
  body?: string;
  link?: string | null;
  data?: Notification["data"];
}

export interface NotificationRow {
  id: string;
  account_id: string;
  bot_id: string | null;
  kind: string;
  category: string;
  title: string;
  body: string;
  link: string | null;
  data: string;
  created_at: number;
  read_at: number | null;
}

/** Kinds that only say "done": a bot's "Notify when this agent finishes" switch silences these. */
export const DONE_KINDS: NotificationKind[] = ["message", "routine.done", "task.done", "coding.deployed"];

/** Kinds that opening the bot's chat counts as having seen. */
const SEEN_IN_CHAT: NotificationKind[] = ["message", "routine.done", "routine.failed", "run.failed", "task.done", "task.failed"];

export function defaultCategory(kind: NotificationKind): NotificationCategory {
  if (kind === "approval" || kind.endsWith(".failed") || kind === "coding.review") return "needs_you";
  if (kind.startsWith("routine.")) return "scheduled";
  return "updates";
}

export function toNotification(r: NotificationRow): Notification {
  let data: Notification["data"] = {};
  try {
    data = JSON.parse(r.data) as Notification["data"];
  } catch {
    // keep {}
  }
  return {
    id: r.id,
    botId: r.bot_id,
    kind: r.kind as NotificationKind,
    category: r.category as NotificationCategory,
    title: r.title,
    body: r.body,
    link: r.link,
    data,
    createdAt: r.created_at,
    readAt: r.read_at,
  };
}

type Publish = (e: ServerEvent) => Promise<unknown>;

const hubPublish = (env: Env, accountId: string): Publish => (e) => env.HUB.get(env.HUB.idFromName(accountId)).publish(e);

/**
 * Store a notification and push it. `publish` defaults to the account hub; the hub passes its own
 * so it doesn't call itself through a stub. Never throws: a notice must not break the work it's about.
 */
export async function notify(env: Env, accountId: string, n: NotifyInput, publish: Publish = hubPublish(env, accountId)): Promise<Notification | null> {
  try {
    return await notifyOrThrow(env, accountId, n, publish);
  } catch (err) {
    console.error("notify failed", err);
    return null;
  }
}

/** notify() for durable callers: throws so the caller retries; idempotent when `n.id` is set. */
export async function notifyOrThrow(env: Env, accountId: string, n: NotifyInput, publish: Publish = hubPublish(env, accountId)): Promise<Notification | null> {
  {
    const row: NotificationRow = {
      id: n.id ?? newId("ntf"),
      account_id: accountId,
      bot_id: n.botId ?? null,
      kind: n.kind,
      category: n.category ?? defaultCategory(n.kind),
      title: n.title.slice(0, 200),
      body: (n.body ?? "").replace(/\s+/g, " ").trim().slice(0, 600),
      link: n.link ?? null,
      data: JSON.stringify(n.data ?? {}),
      created_at: Date.now(),
      read_at: null,
    };
    const res = await env.DB.prepare(
      `INSERT OR IGNORE INTO notifications (id, account_id, bot_id, kind, category, title, body, link, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(row.id, row.account_id, row.bot_id, row.kind, row.category, row.title, row.body, row.link, row.data, row.created_at)
      .run();
    if (!res.meta.changes) return null; // already delivered on an earlier attempt
    const notification = toNotification(row);
    // Live push is best effort: clients reload the feed when they reconnect.
    await publish({ type: "notification.created", notification }).catch(() => {});
    // Only a fresh insert gets here, so a retried delivery never emails twice. Never throws.
    await emailNotice(env, accountId, notification);
    return notification;
  }
}

export type ReadWhere = { ids: string[] } | { all: true } | { approvalId: string } | { botId: string };

/** Mark notifications read and tell open clients which ones. Returns the ids it changed. */
export async function markNotificationsRead(env: Env, accountId: string, where: ReadWhere, publish: Publish = hubPublish(env, accountId)): Promise<string[]> {
  const now = Date.now();
  let sql = `UPDATE notifications SET read_at = ? WHERE account_id = ? AND read_at IS NULL`;
  const binds: unknown[] = [now, accountId];
  if ("ids" in where) {
    const ids = where.ids.filter((i) => typeof i === "string").slice(0, 200);
    if (!ids.length) return [];
    sql += ` AND id IN (${ids.map(() => "?").join(",")})`;
    binds.push(...ids);
  } else if ("approvalId" in where) {
    sql += ` AND kind = 'approval' AND json_extract(data, '$.approvalId') = ?`;
    binds.push(where.approvalId);
  } else if ("botId" in where) {
    sql += ` AND bot_id = ? AND kind IN (${SEEN_IN_CHAT.map(() => "?").join(",")})`;
    binds.push(where.botId, ...SEEN_IN_CHAT);
  }
  const res = await env.DB.prepare(`${sql} RETURNING id`).bind(...binds).all<{ id: string }>();
  const ids = (res.results ?? []).map((r) => r.id);
  if (ids.length) await publish({ type: "notifications.read", ids, all: "all" in where ? true : undefined, at: now });
  return ids;
}

export async function listNotifications(env: Env, accountId: string, opts: { before?: number; limit?: number }): Promise<{ items: Notification[]; unread: number }> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
  const rows = await env.DB.prepare(`SELECT * FROM notifications WHERE account_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT ?`)
    .bind(accountId, opts.before ?? Number.MAX_SAFE_INTEGER, limit)
    .all<NotificationRow>();
  const unread = await env.DB.prepare(`SELECT COUNT(*) AS n FROM notifications WHERE account_id = ? AND read_at IS NULL`).bind(accountId).first<{ n: number }>();
  return { items: (rows.results ?? []).map(toNotification), unread: unread?.n ?? 0 };
}

/** Keep the feed bounded: drop read notices older than 30 days. Called opportunistically. */
export async function pruneNotifications(env: Env, accountId: string): Promise<void> {
  await env.DB.prepare(`DELETE FROM notifications WHERE account_id = ? AND read_at IS NOT NULL AND created_at < ?`)
    .bind(accountId, Date.now() - 30 * 86_400_000)
    .run();
}
