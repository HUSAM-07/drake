// Vercel: we link a Vercel project to the repo and Vercel's Git integration builds every push (a
// preview per PR branch, production on the default branch). We never build; we read the URLs.
// The user's Vercel account must have the Vercel GitHub app on the repo; linking fails otherwise.
import type { DeployContext, DeployResult, DeployTarget } from "../deploy";

export interface VercelConfig {
  token: string;
  teamId?: string | null;
  apiBase?: string;
  fetch?: typeof fetch;
}

const READY = "READY";
const FAILED = new Set(["ERROR", "CANCELED"]);

export function vercel(cfg: VercelConfig): DeployTarget & { ensureProject(ctx: DeployContext): Promise<{ id: string; name: string }>; setEnv(projectId: string, vars: Record<string, string>): Promise<void> } {
  const api = (cfg.apiBase ?? "https://api.vercel.com").replace(/\/$/, "");
  const f = cfg.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const team = (path: string) => (cfg.teamId ? `${path}${path.includes("?") ? "&" : "?"}teamId=${encodeURIComponent(cfg.teamId)}` : path);

  async function call<T>(path: string, init: RequestInit = {}): Promise<{ status: number; body: T }> {
    const res = await f(`${api}${team(path)}`, { signal: AbortSignal.timeout(30_000), ...init, headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json", ...(init.headers ?? {}) } });
    const body = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
    if (!res.ok && res.status !== 404) throw new Error(`Vercel: ${body?.error?.message ?? `${res.status} ${path}`}`);
    return { status: res.status, body };
  }

  async function ensureProject(ctx: DeployContext) {
    const name = ctx.app.slug;
    const got = await call<{ id: string; name: string }>(`/v9/projects/${encodeURIComponent(name)}`);
    if (got.status !== 404) return { id: got.body.id, name: got.body.name };
    const created = await call<{ id: string; name: string }>(`/v10/projects`, { method: "POST", body: JSON.stringify({ name, gitRepository: { type: "github", repo: ctx.app.repo } }) });
    return { id: created.body.id, name: created.body.name };
  }

  async function setEnv(projectId: string, vars: Record<string, string>) {
    const list = Object.entries(vars).map(([key, value]) => ({ key, value, type: "encrypted", target: ["production", "preview", "development"] }));
    if (list.length) await call(`/v10/projects/${projectId}/env?upsert=true`, { method: "POST", body: JSON.stringify(list) });
  }

  /** The newest deployment for this commit/branch (and target), as a DeployResult. */
  async function find(ctx: DeployContext, target: "preview" | "production"): Promise<DeployResult> {
    const project = await ensureProject(ctx);
    if (ctx.vars) await setEnv(project.id, ctx.vars);
    const q = target === "production" ? `&target=production` : "";
    const { body } = await call<{ deployments?: any[] }>(`/v6/deployments?projectId=${project.id}&limit=20${q}`);
    const deployments = body.deployments ?? [];
    const match = deployments.find((d) => d.meta?.githubCommitSha === ctx.sha) ?? (target === "preview" ? deployments.find((d) => d.meta?.githubCommitRef === ctx.branch) : deployments[0]);
    if (!match) return { status: "building", url: null, detail: "Waiting for Vercel to pick up the push" };
    const state = match.readyState ?? match.state;
    if (FAILED.has(state)) return { status: "failed", url: match.inspectorUrl ?? null, detail: `Vercel deployment ${state.toLowerCase()}` };
    const url = target === "production" ? `https://${project.name}.vercel.app` : `https://${match.url}`;
    return { status: state === READY ? "ready" : "building", url };
  }

  return {
    kind: "vercel",
    runsOn: "server",
    needsArtifact: false,
    ensureProject,
    setEnv,
    preview: (ctx) => find(ctx, "preview"),
    promote: (ctx) => find(ctx, "production"),
  };
}
