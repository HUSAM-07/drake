// HTTP routes for coding agents (spec → PR → deploy): GitHub App install + repos, a project's
// coding setup, its spec tasks and their human gates, runners, deploy-target connectors, the cloud
// Claude Code sign-in, and the public side (GitHub webhooks, the runner socket).
import { appLabel, appSlug, scriptName, type AgentHost, type DeployKind, type DriverId, type ProjectCoding, type ProjectRepo } from "@shipwith/core";
import { Hono, type Context } from "hono";
import { accountForToken, type AppEnv } from "./auth";
import { getProject } from "./board";
import { cloudflareConnector, connectCloudflare, connectCloudflareLogin, connectVercel, managedDeploysAvailable, vercelConnector } from "./connectors/deploy";
import { accountForInstallation, accountRepos, githubAvailable, installations, installState, readInstallState, removeInstallation, saveInstallation, scm } from "./connectors/github";
import { parseCoding } from "./do/coding";
import type { Env } from "./env";
import { entitlements } from "./plans";

const hubStub = (env: Env, accountId: string) => env.HUB.get(env.HUB.idFromName(accountId));
const computerStub = (env: Env, accountId: string) => env.COMPUTER.get(env.COMPUTER.idFromName(accountId));
const send = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

async function body<T>(c: Context): Promise<Partial<T>> {
  try {
    return (await c.req.json()) as Partial<T>;
  } catch {
    return {};
  }
}

/** Hub calls: "[code] detail" errors become 4xx JSON. */
async function call(fn: () => Promise<unknown>): Promise<Response> {
  try {
    return send((await fn()) ?? { ok: true });
  } catch (err) {
    const m = /^\[(\w+)\] (.*)$/s.exec((err as Error).message);
    if (!m) return send({ error: "failed", detail: (err as Error).message }, 400);
    return send({ error: m[1], detail: m[2] }, m[1] === "not_found" ? 404 : 409);
  }
}

const DRIVERS: DriverId[] = ["claude-code", "codex", "shipwith"];
const DEPLOYS: (DeployKind | "none")[] = ["shipwith-cloudflare", "cloudflare", "vercel", "none"];
const ARTIFACT_LIMIT = 40 * 1024 * 1024;

// =================================================================== authenticated (/api/…)

export const codingApi = new Hono<AppEnv>();

/** Everything the setup screens need in one call. */
codingApi.get("/coding/setup", async (c) => {
  const a = c.get("account");
  const [ent, insts, vercel, cloudflare, runners, claude] = await Promise.all([
    entitlements(c.env, a.id),
    githubAvailable(c.env) ? installations(c.env, a.id) : Promise.resolve([]),
    vercelConnector(c.env, a.id),
    cloudflareConnector(c.env, a.id),
    hubStub(c.env, a.id).runners(a.id),
    computerStub(c.env, a.id)
      .claudeStatus()
      .catch(() => ({ available: false, installed: false, version: null, signedIn: null })),
  ]);
  return send({
    entitlements: ent,
    github: { available: githubAvailable(c.env), installations: insts },
    managedDeploys: { available: managedDeploysAvailable(c.env), domain: c.env.APPS_DOMAIN ?? null },
    vercel: vercel ? { connected: true, teamId: vercel.teamId } : { connected: false },
    cloudflare: cloudflare ? { connected: true, accountId: cloudflare.accountId, mode: cloudflare.apiToken ? "token" : "wrangler" } : { connected: false },
    runners,
    cloudClaude: claude,
  });
});

codingApi.post("/github/install", async (c) => {
  if (!githubAvailable(c.env)) return send({ error: "github_unavailable", detail: "GitHub isn't set up on this server" }, 400);
  return send({ url: scm(c.env).installUrl(await installState(c.env, c.get("account").id)) });
});

codingApi.get("/github/repos", async (c) => {
  if (!githubAvailable(c.env)) return send([]);
  return send(await accountRepos(c.env, c.get("account").id));
});

codingApi.delete("/github/installations/:id", async (c) => {
  const owner = await accountForInstallation(c.env, c.req.param("id"));
  if (owner !== c.get("account").id) return send({ error: "not_found" }, 404);
  await removeInstallation(c.env, c.req.param("id"));
  return send({ ok: true });
});

/** A unique app label for managed deploys. */
async function freeAppSlug(env: Env, repo: string, projectId: string): Promise<string> {
  const base = appSlug(repo);
  for (let i = 1; i < 50; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    const taken = await env.DB.prepare(`SELECT id FROM projects WHERE app_slug = ? AND id != ?`).bind(slug, projectId).first();
    if (!taken) return slug;
  }
  return `${base}-${projectId.slice(-6).toLowerCase()}`;
}

codingApi.get("/projects/:id/coding", async (c) => {
  const a = c.get("account");
  const p = await getProject(c.env, a.id, c.req.param("id"));
  if (!p) return send({ error: "not_found" }, 404);
  return send({ coding: parseCoding(p as never), tasks: await hubStub(c.env, a.id).codingList(a.id, p.id) });
});

codingApi.put("/projects/:id/coding", async (c) => {
  const a = c.get("account");
  const p = await getProject(c.env, a.id, c.req.param("id"));
  if (!p) return send({ error: "not_found" }, 404);
  const b = await body<{ repo: string | null; agent: { driver: DriverId; host: AgentHost; runnerId?: string | null; model?: string | null } | null; deploy: { kind: DeployKind | "none" } }>(c);
  const current = parseCoding(p as never);
  let repo: ProjectRepo | null = current.repo;
  if (b.repo !== undefined) {
    if (b.repo === null) repo = null;
    else {
      const found = (await accountRepos(c.env, a.id)).find((r) => r.fullName === b.repo);
      if (!found) return send({ error: "unknown_repo", detail: "Install the shipwith GitHub app on that repository first" }, 400);
      repo = { provider: "github", fullName: found.fullName, installationId: found.installationId, defaultBranch: found.defaultBranch, cloneUrl: found.cloneUrl, htmlUrl: found.htmlUrl, private: found.private };
    }
  }
  let agent = current.agent;
  if (b.agent !== undefined) {
    if (b.agent === null) agent = null;
    else {
      if (!DRIVERS.includes(b.agent.driver)) return send({ error: "unknown_driver" }, 400);
      if (b.agent.host !== "cloud" && b.agent.host !== "local") return send({ error: "unknown_host" }, 400);
      if (b.agent.driver === "codex" && b.agent.host === "cloud") return send({ error: "codex_local_only", detail: "OpenAI doesn't allow Codex sign-in in hosted services yet, so Codex runs on your machine (npx shipwith runner)" }, 400);
      agent = { driver: b.agent.driver, host: b.agent.host, runnerId: b.agent.runnerId ?? null, model: b.agent.model?.trim() || null };
    }
  }
  let deploy = current.deploy;
  let slug = current.appSlug;
  if (b.deploy !== undefined) {
    const kind = b.deploy?.kind ?? "none";
    if (!DEPLOYS.includes(kind)) return send({ error: "unknown_deploy" }, 400);
    if (kind === "shipwith-cloudflare") {
      if (!(await entitlements(c.env, a.id)).managedDeploys) return send({ error: "upgrade_required", detail: "Hosted deploys with preview links are on the Pro and Max plans. Connect your own Cloudflare or Vercel instead." }, 402);
      if (!managedDeploysAvailable(c.env)) return send({ error: "managed_unavailable", detail: "Hosted deploys aren't set up on this server" }, 400);
    }
    if (kind === "vercel" && !(await vercelConnector(c.env, a.id))) return send({ error: "connect_vercel", detail: "Connect Vercel first" }, 400);
    if (kind === "cloudflare" && !(await cloudflareConnector(c.env, a.id))) return send({ error: "connect_cloudflare", detail: "Connect your Cloudflare account first" }, 400);
    deploy = { kind };
  }
  // Checked on the result, since either the agent or the deploy target may be what changed.
  if (deploy.kind === "cloudflare" && agent?.host === "cloud" && !(await cloudflareConnector(c.env, a.id))?.apiToken) {
    return send({ error: "cloudflare_token_needed", detail: "Cloud agents deploy with a Cloudflare API token; a wrangler login only exists on your runner's machine" }, 400);
  }
  if (deploy.kind === "shipwith-cloudflare" && repo && !slug) slug = await freeAppSlug(c.env, repo.fullName, p.id);
  await c.env.DB.prepare(`UPDATE projects SET repo = ?, agent = ?, deploy = ?, app_slug = ? WHERE id = ?`)
    .bind(repo ? JSON.stringify(repo) : null, agent ? JSON.stringify(agent) : null, JSON.stringify(deploy), slug, p.id)
    .run();
  return send({ repo, agent, deploy, appSlug: slug } satisfies ProjectCoding);
});

codingApi.post("/projects/:id/specs", async (c) => {
  const a = c.get("account");
  const p = await getProject(c.env, a.id, c.req.param("id"));
  if (!p) return send({ error: "not_found" }, 404);
  if (!(await entitlements(c.env, a.id)).codingAgents) return send({ error: "upgrade_required", detail: "Coding agents (spec → PR) are on the Pro and Max plans." }, 402);
  const b = await body<{ title: string; body: string; docs: { name: string; text: string }[] }>(c);
  const title = b.title?.trim().slice(0, 200);
  if (!title) return send({ error: "title_required" }, 400);
  const docs = (Array.isArray(b.docs) ? b.docs : [])
    .filter((d) => d && typeof d.name === "string" && typeof d.text === "string")
    .slice(0, 10)
    .map((d) => ({ name: d.name.slice(0, 200), text: d.text.slice(0, 60_000) }));
  return call(() => hubStub(c.env, a.id).codingCreate(a.id, { projectId: p.id, title, body: (b.body ?? "").slice(0, 20_000), docs }));
});

codingApi.get("/coding/tasks/:id", (c) => call(() => hubStub(c.env, c.get("account").id).codingTask(c.get("account").id, c.req.param("id"))));
codingApi.put("/coding/tasks/:id/spec", async (c) => {
  const b = await body<{ spec: string }>(c);
  if (!b.spec?.trim()) return send({ error: "spec_required" }, 400);
  return call(() => hubStub(c.env, c.get("account").id).codingEditSpec(c.get("account").id, c.req.param("id"), b.spec!.slice(0, 100_000)));
});
codingApi.post("/coding/tasks/:id/approve", (c) => call(() => hubStub(c.env, c.get("account").id).codingApprove(c.get("account").id, c.req.param("id"))));
codingApi.post("/coding/tasks/:id/changes", async (c) => {
  const b = await body<{ feedback: string }>(c);
  if (!b.feedback?.trim()) return send({ error: "feedback_required" }, 400);
  return call(() => hubStub(c.env, c.get("account").id).codingChanges(c.get("account").id, c.req.param("id"), b.feedback!.slice(0, 20_000)));
});
codingApi.post("/coding/tasks/:id/retry", (c) => call(() => hubStub(c.env, c.get("account").id).codingRetry(c.get("account").id, c.req.param("id"))));
codingApi.post("/coding/tasks/:id/cancel", (c) => call(() => hubStub(c.env, c.get("account").id).codingCancel(c.get("account").id, c.req.param("id"))));

codingApi.get("/runners", async (c) => send(await hubStub(c.env, c.get("account").id).runners(c.get("account").id)));
codingApi.delete("/runners/:id", async (c) => {
  await hubStub(c.env, c.get("account").id).forgetRunner(c.get("account").id, c.req.param("id"));
  return send({ ok: true });
});

/** A runner's build output for a managed deploy (too big for the socket). */
codingApi.post("/runner/artifacts/:jobId", async (c) => {
  const len = Number(c.req.header("content-length") ?? 0);
  if (len > ARTIFACT_LIMIT) return send({ error: "too_large" }, 413);
  const jobId = c.req.param("jobId");
  if (!/^job_[a-z0-9]+$/i.test(jobId)) return send({ error: "bad_job" }, 400);
  const key = `coding-artifacts/${c.get("account").id}/${jobId}.json`;
  await c.env.FILES.put(key, await c.req.arrayBuffer(), { httpMetadata: { contentType: "application/json" } });
  return send({ key });
});

codingApi.put("/connectors/vercel", async (c) => {
  const b = await body<{ token: string; teamId: string }>(c);
  if (!b.token?.trim()) return send({ error: "token_required" }, 400);
  return call(() => connectVercel(c.env, c.get("account").id, b.token!.trim(), b.teamId?.trim() || null));
});

codingApi.put("/connectors/cloudflare", async (c) => {
  const b = await body<{ apiToken: string; accountId: string; useWranglerLogin: boolean }>(c);
  if (b.useWranglerLogin) {
    const acct = b.accountId?.trim() || null;
    if (acct && !/^[0-9a-f]{32}$/.test(acct)) return send({ error: "bad_request", detail: "The account ID is 32 hex characters" }, 400);
    return call(() => connectCloudflareLogin(c.env, c.get("account").id, acct));
  }
  if (!b.apiToken?.trim() || !/^[0-9a-f]{32}$/.test(b.accountId?.trim() ?? "")) return send({ error: "bad_request", detail: "An API token and your 32-character account ID are required" }, 400);
  return call(() => connectCloudflare(c.env, c.get("account").id, b.apiToken!.trim(), b.accountId!.trim()));
});

codingApi.get("/computer/claude", async (c) => send(await computerStub(c.env, c.get("account").id).claudeStatus()));
codingApi.post("/computer/claude/login", (c) => call(() => computerStub(c.env, c.get("account").id).claudeLoginStart()));
codingApi.post("/computer/claude/login/code", async (c) => {
  const b = await body<{ code: string }>(c);
  if (!b.code?.trim()) return send({ error: "code_required" }, 400);
  return call(() => computerStub(c.env, c.get("account").id).claudeLoginInput(b.code!));
});
codingApi.delete("/computer/claude/login", (c) => call(() => computerStub(c.env, c.get("account").id).claudeLoginCancel()));
codingApi.post("/computer/claude/logout", (c) => call(() => computerStub(c.env, c.get("account").id).claudeLogout()));

// =================================================================== public

export const codingPublic = new Hono<AppEnv>();

/** `shipwith runner` connects here (the token rides the query string, like /api/realtime). */
codingPublic.get("/api/runner", async (c) => {
  const acct = await accountForToken(c.env, c.req.query("token") ?? null);
  if (!acct) return c.text("unauthorized", 401);
  const req = new Request(c.req.raw);
  req.headers.set("x-shipwith-account", acct.id);
  req.headers.set("x-shipwith-client", "runner");
  return hubStub(c.env, acct.id).fetch(req);
});

/** GitHub sends the browser back here after the app is installed (or its repos changed). */
codingPublic.get("/api/github/callback", async (c) => {
  const base = c.env.PUBLIC_URL.replace(/\/$/, "");
  const accountId = await readInstallState(c.env, c.req.query("state"));
  const installationId = c.req.query("installation_id");
  if (!accountId || !installationId || !/^\d+$/.test(installationId)) return c.redirect(`${base}/app/connect?github=error`);
  try {
    await saveInstallation(c.env, accountId, installationId);
  } catch (err) {
    console.error("github install failed", err);
    return c.redirect(`${base}/app/connect?github=error`);
  }
  return c.redirect(`${base}/app/connect?github=connected`);
});

codingPublic.post("/hooks/github", async (c) => {
  if (!githubAvailable(c.env)) return c.text("not configured", 404);
  const raw = await c.req.text();
  const source = scm(c.env);
  if (!(await source.verifyWebhook(c.req.header("x-hub-signature-256") ?? null, raw))) return c.text("bad signature", 401);
  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return c.text("bad json", 400);
  }
  const ev = source.parseWebhook(c.req.header("x-github-event") ?? null, payload);
  if (!ev) return c.json({ ok: true, ignored: true });
  const installationId = String(payload.installation?.id ?? "");
  if (ev.type === "installation") {
    if (ev.action === "deleted") await removeInstallation(c.env, installationId);
    return c.json({ ok: true });
  }
  const accountId = installationId ? await accountForInstallation(c.env, installationId) : null;
  if (accountId) c.executionCtx.waitUntil(hubStub(c.env, accountId).scmEvent(accountId, ev));
  return c.json({ ok: true });
});

// =================================================================== managed apps

/**
 * Requests to <label>.<APPS_DOMAIN> go to the app's user Worker in the dispatch namespace. In local
 * tests (no namespace binding) they go to the fake Cloudflare API, which serves uploaded assets.
 */
export async function dispatchApp(request: Request, env: Env): Promise<Response | null> {
  if (!env.APPS_DOMAIN) return null;
  const url = new URL(request.url);
  const label = appLabel(url.hostname, env.APPS_DOMAIN) ?? (env.CF_API_BASE ? (request.headers.get("x-shipwith-app") ?? null) : null);
  if (!label) return null;
  const script = scriptName(label);
  if (env.APPS) {
    try {
      return await env.APPS.get(script).fetch(request);
    } catch (err) {
      if ((err as Error).message.includes("Worker not found")) return new Response("This app isn't deployed (yet).", { status: 404 });
      throw err;
    }
  }
  if (env.CF_API_BASE) return fetch(`${env.CF_API_BASE.replace(/\/$/, "")}/__apps/${script}${url.pathname}`);
  return new Response("Managed apps aren't set up on this server.", { status: 404 });
}
