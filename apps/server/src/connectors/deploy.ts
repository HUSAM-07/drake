// Deploy targets an account connects (their Vercel, their Cloudflare) and the managed target
// (shipwith's own Workers for Platforms namespace), plus backend variables (Supabase).
import { shipwithCloudflare, supabaseBackend, vercel, type DeployKind, type DeployTarget } from "@shipwith/core";
import type { Env } from "../env";
import { getConnector, putConnector } from "./store";

export interface VercelConnector {
  token: string;
  teamId: string | null;
}
export interface CloudflareConnector {
  /** null: deploy with the runner's own `wrangler login` (nothing stored here). */
  apiToken: string | null;
  accountId: string | null;
}

const cfApi = (env: Env) => (env.CF_API_BASE ?? "https://api.cloudflare.com/client/v4").replace(/\/$/, "");
const vercelApi = (env: Env) => (env.VERCEL_API_BASE ?? "https://api.vercel.com").replace(/\/$/, "");

export const managedDeploysAvailable = (env: Env) => !!(env.CF_ACCOUNT_ID && env.CF_API_TOKEN && env.WFP_NAMESPACE && env.APPS_DOMAIN);

export async function connectVercel(env: Env, accountId: string, token: string, teamId: string | null) {
  const res = await fetch(`${vercelApi(env)}/v2/user`, { signal: AbortSignal.timeout(30_000), headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error("Vercel rejected that token");
  const { user } = (await res.json()) as { user?: { username?: string; email?: string } };
  const label = user?.username ?? user?.email ?? "Vercel";
  await putConnector(env, accountId, "vercel", { token, teamId } satisfies VercelConnector, { label, teamId, last4: token.slice(-4) });
  return { label };
}

export async function connectCloudflare(env: Env, accountId: string, apiToken: string, cfAccountId: string) {
  // Account-owned tokens verify under the account; user tokens under /user.
  let ok = (await fetch(`${cfApi(env)}/accounts/${cfAccountId}/tokens/verify`, { signal: AbortSignal.timeout(30_000), headers: { authorization: `Bearer ${apiToken}` } })).ok;
  if (!ok) ok = (await fetch(`${cfApi(env)}/user/tokens/verify`, { signal: AbortSignal.timeout(30_000), headers: { authorization: `Bearer ${apiToken}` } })).ok;
  if (!ok) throw new Error("Cloudflare rejected that token");
  const acct = await fetch(`${cfApi(env)}/accounts/${cfAccountId}`, { signal: AbortSignal.timeout(30_000), headers: { authorization: `Bearer ${apiToken}` } });
  const name = acct.ok ? ((await acct.json()) as { result?: { name?: string } }).result?.name : null;
  await putConnector(env, accountId, "cloudflare", { apiToken, accountId: cfAccountId } satisfies CloudflareConnector, { label: name ?? cfAccountId, accountId: cfAccountId, last4: apiToken.slice(-4) });
  return { label: name ?? cfAccountId };
}

/** Deploy with the runner machine's own `wrangler login`: no Cloudflare credential reaches shipwith. */
export async function connectCloudflareLogin(env: Env, accountId: string, cfAccountId: string | null) {
  await putConnector(env, accountId, "cloudflare", { apiToken: null, accountId: cfAccountId } satisfies CloudflareConnector, { label: "Your runner's wrangler login", accountId: cfAccountId, mode: "wrangler" });
  return { label: "Your runner's wrangler login" };
}

export const vercelConnector = async (env: Env, accountId: string) => (await getConnector<VercelConnector>(env, accountId, "vercel"))?.config ?? null;
export const cloudflareConnector = async (env: Env, accountId: string) => (await getConnector<CloudflareConnector>(env, accountId, "cloudflare"))?.config ?? null;

/** A server-side deploy target (managed Cloudflare, Vercel). The user's Cloudflare runs on the host instead. */
export async function serverTarget(env: Env, accountId: string, kind: DeployKind): Promise<DeployTarget> {
  if (kind === "shipwith-cloudflare") {
    if (!managedDeploysAvailable(env)) throw new Error("Managed deploys aren't set up on this server");
    return shipwithCloudflare({ accountId: env.CF_ACCOUNT_ID!, apiToken: env.CF_API_TOKEN!, namespace: env.WFP_NAMESPACE!, appsDomain: env.APPS_DOMAIN!, apiBase: env.CF_API_BASE });
  }
  if (kind === "vercel") {
    const v = await vercelConnector(env, accountId);
    if (!v) throw new Error("Connect Vercel first");
    return vercel({ token: v.token, teamId: v.teamId, apiBase: env.VERCEL_API_BASE });
  }
  throw new Error(`${kind} deploys run next to the code, not on the server`);
}

/** The app's backend variables (Supabase URL + anon key) when the project has a Supabase project. */
export async function backendVars(env: Env, accountId: string, supabaseRef: string | null): Promise<Record<string, string>> {
  if (!supabaseRef) return {};
  const conn = await getConnector<{ token: string }>(env, accountId, "supabase");
  if (!conn) return {};
  return supabaseBackend({ token: conn.config.token, apiBase: env.SUPABASE_API_BASE }).envFor(supabaseRef);
}
