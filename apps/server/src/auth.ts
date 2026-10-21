import type { Context, Next } from "hono";
import { hashPassword, randomCode, randomToken, sha256, verifyPassword } from "./crypto";
import type { AccountRow, Env } from "./env";
import { id as newId } from "@shipwith/core";

export type AppEnv = { Bindings: Env; Variables: { account: AccountRow } };

export async function createAccount(env: Env, email: string, password: string, name: string): Promise<AccountRow> {
  const acct: AccountRow = { id: newId("acct"), email: email.toLowerCase().trim(), name: name.trim(), settings: "{}", created_at: Date.now() };
  await env.DB.prepare(`INSERT INTO accounts (id, email, name, password_hash, settings, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(acct.id, acct.email, acct.name, await hashPassword(password), acct.settings, acct.created_at)
    .run();
  return acct;
}

export async function login(env: Env, email: string, password: string): Promise<AccountRow | null> {
  const row = await env.DB.prepare(`SELECT * FROM accounts WHERE email = ?`).bind(email.toLowerCase().trim()).first<AccountRow & { password_hash: string }>();
  if (!row || !(await verifyPassword(password, row.password_hash))) return null;
  const { password_hash: _ph, ...acct } = row;
  return acct;
}

export async function issueToken(env: Env, accountId: string, kind: "web" | "cli" | "api", label = ""): Promise<string> {
  const token = `drk_${randomToken(32)}`;
  const ttl = kind === "web" ? 30 * 86400_000 : kind === "cli" ? 180 * 86400_000 : null;
  await env.DB.prepare(`INSERT INTO tokens (hash, account_id, kind, label, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(await sha256(token), accountId, kind, label, Date.now(), ttl ? Date.now() + ttl : null)
    .run();
  return token;
}

export async function revokeToken(env: Env, token: string): Promise<void> {
  await env.DB.prepare(`DELETE FROM tokens WHERE hash = ?`).bind(await sha256(token)).run();
}

export async function accountForToken(env: Env, token: string | null | undefined): Promise<AccountRow | null> {
  if (!token || !token.startsWith("drk_")) return null;
  const hash = await sha256(token);
  const row = await env.DB.prepare(
    `SELECT a.id, a.email, a.name, a.settings, a.created_at, t.expires_at FROM tokens t JOIN accounts a ON a.id = t.account_id WHERE t.hash = ?`,
  )
    .bind(hash)
    .first<AccountRow & { expires_at: number | null }>();
  if (!row) return null;
  if (row.expires_at && row.expires_at < Date.now()) return null;
  const { expires_at: _e, ...acct } = row;
  return acct;
}

export function bearer(c: Context): string | null {
  const h = c.req.header("authorization");
  if (h?.startsWith("Bearer ")) return h.slice(7).trim();
  return c.req.query("token") ?? null;
}

export async function requireAuth(c: Context<AppEnv>, next: Next) {
  const acct = await accountForToken(c.env, bearer(c));
  if (!acct) return c.json({ error: "unauthorized" }, 401);
  c.set("account", acct);
  await next();
}

// ------------------------------------------------------------- CLI device login

export async function startCliLogin(env: Env): Promise<{ code: string; pollSecret: string; expiresAt: number }> {
  const code = `${randomCode(4)}-${randomCode(4)}`;
  const pollSecret = randomToken(24);
  const expiresAt = Date.now() + 10 * 60_000;
  await env.DB.prepare(`INSERT INTO cli_logins (code, poll_secret, created_at, expires_at) VALUES (?, ?, ?, ?)`).bind(code, pollSecret, Date.now(), expiresAt).run();
  return { code, pollSecret, expiresAt };
}

export async function approveCliLogin(env: Env, code: string, accountId: string): Promise<boolean> {
  const row = await env.DB.prepare(`SELECT * FROM cli_logins WHERE code = ? AND expires_at > ? AND account_id IS NULL`).bind(code.toUpperCase(), Date.now()).first();
  if (!row) return false;
  const token = await issueToken(env, accountId, "cli", "shipwith cli");
  await env.DB.prepare(`UPDATE cli_logins SET account_id = ?, token = ? WHERE code = ?`).bind(accountId, token, code.toUpperCase()).run();
  return true;
}

export async function pollCliLogin(env: Env, code: string, pollSecret: string): Promise<{ status: "pending" | "approved" | "expired"; token?: string }> {
  const row = await env.DB.prepare(`SELECT * FROM cli_logins WHERE code = ? AND poll_secret = ?`).bind(code.toUpperCase(), pollSecret).first<any>();
  if (!row || row.expires_at < Date.now()) return { status: "expired" };
  if (!row.token) return { status: "pending" };
  // One-shot: hand the token over and forget it.
  await env.DB.prepare(`DELETE FROM cli_logins WHERE code = ?`).bind(row.code).run();
  return { status: "approved", token: row.token };
}
