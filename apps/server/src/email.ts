// Email updates over Cloudflare Email Sending (the EMAIL send_email binding). Off until the user
// turns it on in Settings → Notifications:
//  - instant: each new notice in the chosen categories, as it lands in the bell (notifications.ts)
//  - digest: once a day at a chosen local hour, the unread notices since the last digest (maintenance cron)
// Every email carries a signed one-click unsubscribe link (RFC 8058) that turns both off.
import type { Notification, NotificationCategory } from "@shipwith/core";
import { inQuietHours } from "./connectors/delivery";
import { hmacSha256Hex, requireSecret, timingSafeEqual } from "./crypto";
import type { AccountSettings, EmailPrefs, Env } from "./env";
import { toNotification, type NotificationRow } from "./notifications";

export const EMAIL_CATEGORIES: NotificationCategory[] = ["needs_you", "scheduled", "updates"];
const CATEGORY_TITLE: Record<NotificationCategory, string> = { needs_you: "Needs you", scheduled: "Scheduled", updates: "Updates" };
export const EMAIL_OFF: EmailPrefs = { instant: [], digestHour: null };

const HOUR = 3_600_000;
/** The cron runs every 15 minutes, so the digest hour sees up to four runs; this keeps it to one a day. */
const DIGEST_GAP = 20 * HOUR;
const DIGEST_MAX = 50;

export type SendResult = { ok: true; messageId: string } | { ok: false; error: string };

/** A client's email prefs, cleaned: known categories only, a whole hour 0–23 or null. */
export function cleanEmailPrefs(v: unknown): EmailPrefs {
  if (!v || typeof v !== "object") return EMAIL_OFF;
  const o = v as { instant?: unknown; digestHour?: unknown };
  const instant = Array.isArray(o.instant) ? EMAIL_CATEGORIES.filter((c) => (o.instant as unknown[]).includes(c)) : [];
  const h = o.digestHour;
  return { instant, digestHour: typeof h === "number" && Number.isInteger(h) && h >= 0 && h < 24 ? h : null };
}

function parseSettings(raw: string | null | undefined): AccountSettings {
  try {
    return JSON.parse(raw || "{}") as AccountSettings;
  } catch {
    return {};
  }
}

function localHour(tz: string | undefined, at: number): number {
  const hour = (timeZone: string) => Number(new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }).format(new Date(at))) % 24;
  try {
    return hour(tz || "UTC");
  } catch {
    return hour("UTC"); // an unknown zone name
  }
}

// ---------------------------------------------------------------- unsubscribe

const unsubscribeSig = (env: Env, accountId: string) => hmacSha256Hex(requireSecret(env), `email-unsubscribe:${accountId}`);

export async function unsubscribeUrl(env: Env, accountId: string): Promise<string> {
  const q = new URLSearchParams({ a: accountId, s: await unsubscribeSig(env, accountId) });
  return `${env.PUBLIC_URL}/api/email/unsubscribe?${q}`;
}

export async function verifyUnsubscribe(env: Env, accountId: string, sig: string): Promise<boolean> {
  return !!accountId && !!sig && timingSafeEqual(await unsubscribeSig(env, accountId), sig);
}

/** Turn every email update off for the account (the unsubscribe link). */
export async function turnEmailOff(env: Env, accountId: string): Promise<void> {
  await env.DB.prepare(`UPDATE accounts SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.email', json(?)) WHERE id = ?`)
    .bind(JSON.stringify(EMAIL_OFF), accountId)
    .run();
}

// ---------------------------------------------------------------- rendering

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/** An in-app path (`/app/bot/x`) as a full URL; anything else falls back to the app. */
function appUrl(env: Env, link: string | null | undefined): string {
  return `${env.PUBLIC_URL}${link && link.startsWith("/") && !link.startsWith("//") ? link : "/app"}`;
}

interface Rendered {
  subject: string;
  text: string;
  /** The body; send() wraps it in the layout and footer. */
  html: string;
}

const button = (href: string, label: string) =>
  `<a href="${esc(href)}" style="display:inline-block;background:#262626;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:10px;font-weight:500">${esc(label)}</a>`;

function layout(env: Env, body: string, unsubscribe: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#262626">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
<div style="background:#ffffff;border-radius:16px;padding:28px">${body}</div>
<p style="font-size:12px;line-height:1.5;color:#737373;margin:16px 4px 0">You're getting this because you turned on email updates in shipwith (Settings → Notifications).
<a href="${esc(`${env.PUBLIC_URL}/app/settings/notifications`)}" style="color:#737373">Change what you get</a> · <a href="${esc(unsubscribe)}" style="color:#737373">Unsubscribe</a></p>
</div></body></html>`;
}

export function renderNotice(env: Env, n: Pick<Notification, "title" | "body" | "link" | "category">): Rendered {
  const url = appUrl(env, n.link);
  return {
    subject: n.title,
    text: `${n.title}\n\n${n.body ? `${n.body}\n\n` : ""}Open in shipwith: ${url}`,
    html: `<p style="font-size:12px;color:#737373;margin:0 0 8px">${esc(CATEGORY_TITLE[n.category])}</p>
<h1 style="font-size:18px;line-height:1.35;margin:0 0 12px">${esc(n.title)}</h1>
${n.body ? `<p style="font-size:14px;line-height:1.55;margin:0 0 20px;white-space:pre-wrap">${esc(n.body)}</p>` : ""}${button(url, "Open in shipwith")}`,
  };
}

export function renderDigest(env: Env, items: Notification[], more: boolean): Rendered {
  const n = items.length;
  const subject = `${n}${more ? "+" : ""} update${n === 1 && !more ? "" : "s"} from your agents`;
  const text: string[] = [subject];
  const html: string[] = [`<h1 style="font-size:18px;margin:0 0 4px">${esc(subject)}</h1><p style="font-size:13px;color:#737373;margin:0 0 8px">Unread since your last digest.</p>`];
  for (const cat of EMAIL_CATEGORIES) {
    const group = items.filter((i) => i.category === cat);
    if (!group.length) continue;
    text.push("", `${CATEGORY_TITLE[cat]} (${group.length})`);
    html.push(`<h2 style="font-size:13px;color:#737373;font-weight:500;margin:20px 0 4px">${esc(CATEGORY_TITLE[cat])} · ${group.length}</h2>`);
    for (const i of group) {
      const url = appUrl(env, i.link);
      const body = i.body.length > 200 ? `${i.body.slice(0, 199)}…` : i.body;
      text.push(`- ${i.title}${body ? `: ${body}` : ""}\n  ${url}`);
      html.push(
        `<div style="padding:10px 0;border-top:1px solid #ebebeb"><a href="${esc(url)}" style="color:#262626;font-size:14px;font-weight:500;text-decoration:none">${esc(i.title)}</a>${body ? `<div style="font-size:13px;line-height:1.5;color:#525252;margin-top:2px">${esc(body)}</div>` : ""}</div>`,
      );
    }
  }
  if (more) text.push("", "More are waiting in the app.");
  text.push("", `Open shipwith: ${appUrl(env, "/app")}`);
  html.push(`<div style="margin-top:20px">${button(appUrl(env, "/app"), more ? "See everything in shipwith" : "Open shipwith")}</div>`);
  return { subject, text: text.join("\n"), html: html.join("\n") };
}

// ---------------------------------------------------------------- sending

/** Send one email to the account's own address. Never throws: an email must not break the work it's about. */
export async function sendToAccount(env: Env, account: { id: string; email: string }, m: Rendered): Promise<SendResult> {
  if (!env.EMAIL || !env.EMAIL_FROM) return { ok: false, error: "email_unavailable" };
  if (!account.email.includes("@")) return { ok: false, error: "no_address" };
  try {
    const unsubscribe = await unsubscribeUrl(env, account.id);
    const headers: Record<string, string> = { "Auto-Submitted": "auto-generated" };
    // Email Service only accepts https unsubscribe links (local dev runs on http).
    if (unsubscribe.startsWith("https://")) {
      headers["List-Unsubscribe"] = `<${unsubscribe}>`;
      headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
    }
    const res = await env.EMAIL.send({
      to: account.email,
      from: { email: env.EMAIL_FROM, name: "shipwith" },
      subject: m.subject.replace(/\s+/g, " ").trim().slice(0, 200),
      text: `${m.text}\n\n--\nYou turned on email updates in shipwith. Unsubscribe: ${unsubscribe}`,
      html: layout(env, m.html, unsubscribe),
      headers,
    });
    return { ok: true, messageId: res.messageId };
  } catch (err) {
    const code = (err as { code?: unknown }).code;
    console.error("email send failed", code ?? "", err);
    return { ok: false, error: typeof code === "string" ? code : "send_failed" };
  }
}

/** A new notice: email it if the account asked for its category. Quiet hours hold all but "Needs you". */
export async function emailNotice(env: Env, accountId: string, n: Notification, now = Date.now()): Promise<boolean> {
  if (!env.EMAIL) return false;
  try {
    const acct = await env.DB.prepare(`SELECT id, email, settings FROM accounts WHERE id = ?`).bind(accountId).first<{ id: string; email: string; settings: string }>();
    if (!acct) return false;
    const s = parseSettings(acct.settings);
    if (!cleanEmailPrefs(s.email).instant.includes(n.category)) return false;
    if (n.category !== "needs_you" && inQuietHours(s.quietHours ?? null, s.timezone || "UTC", now)) return false;
    return (await sendToAccount(env, acct, renderNotice(env, n))).ok;
  } catch (err) {
    console.error("email notice failed", err);
    return false;
  }
}

export function sendTestEmail(env: Env, account: { id: string; email: string }): Promise<SendResult> {
  return sendToAccount(env, account, {
    subject: "Email updates from shipwith are on",
    text: "This is a test. Your agents will email you here for the categories you turned on, and in a daily digest if you chose one.",
    html: `<h1 style="font-size:18px;margin:0 0 12px">Email updates are on</h1><p style="font-size:14px;line-height:1.55;margin:0 0 20px">This is a test. Your agents will email you here for the categories you turned on, and in a daily digest if you chose one.</p>${button(appUrl(env, "/app"), "Open shipwith")}`,
  });
}

/**
 * The daily digests that are due: accounts at their chosen local hour that haven't had one in 20
 * hours. Each is claimed with a conditional update first, so overlapping cron runs can't both send.
 * An empty day is claimed and skipped. Returns how many went out.
 */
export async function sendDigests(env: Env, now = Date.now()): Promise<number> {
  if (!env.EMAIL) return 0;
  const due = await env.DB.prepare(
    `SELECT id, email, settings, email_digest_at FROM accounts
     WHERE json_extract(settings, '$.email.digestHour') IS NOT NULL AND (email_digest_at IS NULL OR email_digest_at < ?) LIMIT 500`,
  )
    .bind(now - DIGEST_GAP)
    .all<{ id: string; email: string; settings: string; email_digest_at: number | null }>();
  let sent = 0;
  for (const a of due.results ?? []) {
    const s = parseSettings(a.settings);
    const { digestHour } = cleanEmailPrefs(s.email);
    if (digestHour === null || localHour(s.timezone, now) !== digestHour) continue;
    const claim = await env.DB.prepare(`UPDATE accounts SET email_digest_at = ? WHERE id = ? AND (email_digest_at IS NULL OR email_digest_at < ?)`)
      .bind(now, a.id, now - DIGEST_GAP)
      .run();
    if (!claim.meta.changes) continue;
    const since = Math.max(a.email_digest_at ?? 0, now - 24 * HOUR);
    // (since, now]: the next digest starts at this one's `now`, so no notice is in two digests.
    const rows = await env.DB.prepare(`SELECT * FROM notifications WHERE account_id = ? AND read_at IS NULL AND created_at > ? AND created_at <= ? ORDER BY created_at DESC LIMIT ?`)
      .bind(a.id, since, now, DIGEST_MAX + 1)
      .all<NotificationRow>();
    const items = (rows.results ?? []).map(toNotification);
    if (!items.length) continue;
    const r = await sendToAccount(env, a, renderDigest(env, items.slice(0, DIGEST_MAX), items.length > DIGEST_MAX));
    if (r.ok) sent++;
  }
  return sent;
}
