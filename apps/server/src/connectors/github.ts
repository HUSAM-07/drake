// GitHub, as the shipwith GitHub App. Users install it on the repositories they pick; the app's
// private key (a Worker secret) mints short-lived installation tokens, so no user token is kept.
import { github, type Repo, type SourceControl } from "@shipwith/core";
import { b64url, fromB64url, hmacSha256Hex, timingSafeEqual } from "../crypto";
import type { Env } from "../env";

const enc = new TextEncoder();
const dec = new TextDecoder();

export const githubAvailable = (env: Env) => !!(env.GITHUB_APP_ID && env.GITHUB_APP_SLUG && env.GITHUB_APP_PRIVATE_KEY);

let cached: { key: string; scm: SourceControl } | null = null;

/** The GitHub source-control adapter for this deployment (tokens are cached per isolate). */
export function scm(env: Env): SourceControl {
  if (!githubAvailable(env)) throw new Error("GitHub isn't set up on this server");
  const key = `${env.GITHUB_APP_ID}|${env.GITHUB_API_BASE ?? ""}`;
  if (cached?.key !== key) {
    cached = {
      key,
      scm: github({ appId: env.GITHUB_APP_ID!, slug: env.GITHUB_APP_SLUG!, privateKey: env.GITHUB_APP_PRIVATE_KEY!, webhookSecret: env.GITHUB_WEBHOOK_SECRET ?? "", apiBase: env.GITHUB_API_BASE, webBase: env.GITHUB_WEB_BASE }),
    };
  }
  return cached.scm;
}

const stateKey = (env: Env) => `github-install:${env.ENCRYPTION_KEY ?? env.INTERNAL_SECRET ?? "dev"}`;

/** Signed state for the install redirect: which account started it, for 30 minutes. */
export async function installState(env: Env, accountId: string): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify({ a: accountId, e: Date.now() + 30 * 60_000 })));
  return `${payload}.${await hmacSha256Hex(stateKey(env), payload)}`;
}

export async function readInstallState(env: Env, state: string | undefined): Promise<string | null> {
  const [payload, sig] = (state ?? "").split(".");
  if (!payload || !sig || !timingSafeEqual(await hmacSha256Hex(stateKey(env), payload), sig)) return null;
  try {
    const s = JSON.parse(dec.decode(fromB64url(payload))) as { a: string; e: number };
    return s.e > Date.now() ? s.a : null;
  } catch {
    return null;
  }
}

export async function saveInstallation(env: Env, accountId: string, installationId: string): Promise<{ login: string }> {
  const acct = await scm(env).installationAccount(installationId);
  await env.DB.prepare(
    `INSERT INTO scm_installations (installation_id, provider, account_id, account_login, created_at) VALUES (?, 'github', ?, ?, ?)
     ON CONFLICT(provider, installation_id) DO UPDATE SET account_id = excluded.account_id, account_login = excluded.account_login`,
  )
    .bind(installationId, accountId, acct.login, Date.now())
    .run();
  return acct;
}

export async function installations(env: Env, accountId: string): Promise<{ installationId: string; login: string }[]> {
  const rows = await env.DB.prepare(`SELECT installation_id, account_login FROM scm_installations WHERE account_id = ? AND provider = 'github' ORDER BY created_at`).bind(accountId).all<{ installation_id: string; account_login: string }>();
  return rows.results.map((r) => ({ installationId: r.installation_id, login: r.account_login }));
}

export async function accountForInstallation(env: Env, installationId: string): Promise<string | null> {
  const r = await env.DB.prepare(`SELECT account_id FROM scm_installations WHERE provider = 'github' AND installation_id = ?`).bind(installationId).first<{ account_id: string }>();
  return r?.account_id ?? null;
}

export async function removeInstallation(env: Env, installationId: string): Promise<void> {
  await env.DB.prepare(`DELETE FROM scm_installations WHERE provider = 'github' AND installation_id = ?`).bind(installationId).run();
}

/** Every repo the account's installations can reach. */
export async function accountRepos(env: Env, accountId: string): Promise<Repo[]> {
  const out: Repo[] = [];
  for (const inst of await installations(env, accountId)) {
    try {
      out.push(...(await scm(env).listRepos(inst.installationId)));
    } catch (err) {
      // An uninstalled app 404s; drop it so the list keeps working.
      if ((err as { status?: number }).status === 404) await removeInstallation(env, inst.installationId);
      else throw err;
    }
  }
  return out;
}
