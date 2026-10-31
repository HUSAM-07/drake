// HTTP routes for coding agents (spec → PR → deploy): GitHub App install + repos, a project's
// coding setup, its spec tasks and their human gates, runners, deploy-target connectors, the cloud
// Claude Code sign-in, and the public side (GitHub webhooks, the runner socket).
import { appLabel, appSlug, defaultDrivers, parseAutonomy, scriptName, USER_COMMANDS, type AgentHost, type CommandBody, type DeployKind, type DriverId, type ProjectCoding, type ProjectRepo, type TaskState } from "@shipwith/core";
import { Hono, type Context } from "hono";
import type { AppEnv } from "./auth";
import { issueSocketTicket, redeemSocketTicket, registerRunner, revokeRunner, runnerForSecret } from "./sockets";
import { getProject } from "./board";
import { cloudflareConnector, connectCloudflare, connectCloudflareLogin, connectVercel, managedDeploysAvailable, vercelConnector } from "./connectors/deploy";
import { accountForInstallation, accountRepos, githubAvailable, InstallationError, installations, installState, readInstallState, removeInstallation, saveInstallation, scm } from "./connectors/github";
import { once } from "./connectors/store";
import { getConnection } from "./connections/store";
import { parseCoding, parseCodingConfig } from "./do/coding";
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
    if (!m) {
      // Not one of our "[code] message" errors: log it, and don't hand internals to the client.
      const requestId = crypto.randomUUID();
      console.error(`coding call ${requestId}`, err);
      return send({ error: "failed", detail: `That didn't work (request ${requestId}). Try again.`, requestId }, 400);
    }
    return send({ error: m[1], detail: m[2] }, m[1] === "not_found" ? 404 : 409);
  }
}

/** Every registered coding agent: Claude Code, Codex, the shipwith agent, and the CLIs added since (ACP, OpenCode, Cursor). */
const AGENTS = defaultDrivers();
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

/** A project's pipeline-v2 settings (02 §4, §7): which pipeline, its autonomy, setup and checks. */
async function pipelineSettings(env: Env, projectId: string) {
  const r = await env.DB.prepare(`SELECT pipeline, autonomy, coding_config FROM projects WHERE id = ?`).bind(projectId).first<{ pipeline: string | null; autonomy: string | null; coding_config: string | null }>();
  let autonomy: unknown = null;
  try {
    autonomy = r?.autonomy ? JSON.parse(r.autonomy) : null;
  } catch {
    autonomy = null;
  }
  return { pipeline: r?.pipeline === "v2" ? "v2" : "v1", autonomy: parseAutonomy(autonomy), config: parseCodingConfig(r?.coding_config) };
}

codingApi.get("/projects/:id/coding", async (c) => {
  const a = c.get("account");
  const p = await getProject(c.env, a.id, c.req.param("id"));
  if (!p) return send({ error: "not_found" }, 404);
  return send({ coding: parseCoding(p as never), ...(await pipelineSettings(c.env, p.id)), tasks: await hubStub(c.env, a.id).codingList(a.id, p.id) });
});

codingApi.put("/projects/:id/pipeline", async (c) => {
  const a = c.get("account");
  const p = await getProject(c.env, a.id, c.req.param("id"));
  if (!p) return send({ error: "not_found" }, 404);
  const b = await body<{ pipeline: "v1" | "v2"; autonomy: unknown; config: unknown }>(c);
  const cur = await pipelineSettings(c.env, p.id);
  if (b.pipeline !== undefined && b.pipeline !== "v1" && b.pipeline !== "v2") return send({ error: "unknown_pipeline" }, 400);
  const pipeline = b.pipeline ?? cur.pipeline;
  const autonomy = b.autonomy !== undefined ? parseAutonomy(b.autonomy) : cur.autonomy;
  const config = b.config !== undefined ? parseCodingConfig(JSON.stringify(b.config ?? {})) : cur.config;
  await c.env.DB.prepare(`UPDATE projects SET pipeline = ?, autonomy = ?, coding_config = ? WHERE id = ?`).bind(pipeline, JSON.stringify(autonomy), JSON.stringify(config), p.id).run();
  return send({ pipeline, autonomy, config });
});

codingApi.put("/projects/:id/coding", async (c) => {
  const a = c.get("account");
  const p = await getProject(c.env, a.id, c.req.param("id"));
  if (!p) return send({ error: "not_found" }, 404);
  const b = await body<{ repo: string | null; agent: { driver: DriverId; host: AgentHost; runnerId?: string | null; model?: string | null; connectionId?: string | null } | null; deploy: { kind: DeployKind | "none" } }>(c);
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
      if (!AGENTS.has(b.agent.driver)) return send({ error: "unknown_driver" }, 400);
      if (b.agent.host !== "cloud" && b.agent.host !== "local") return send({ error: "unknown_host" }, 400);
      if (b.agent.driver === "codex" && b.agent.host === "cloud") return send({ error: "codex_local_only", detail: "OpenAI doesn't allow Codex sign-in in hosted services yet, so Codex runs on your machine (npx shipwith@latest runner)" }, 400);
      const driver = AGENTS.get(b.agent.driver);
      if (b.agent.host === "cloud" && !driver.capabilities.hosts.includes("container")) return send({ error: "local_only", detail: `${driver.label} runs on your machine, with its own sign-in (npx shipwith@latest runner)` }, 400);
      // The shipwith agent's api connection (unset: OpenRouter, else the account's first api connection).
      const connectionId = b.agent.connectionId ?? null;
      if (connectionId && !(await getConnection(c.env, a.id, connectionId))) return send({ error: "unknown_connection" }, 400);
      agent = { driver: b.agent.driver, host: b.agent.host, runnerId: b.agent.runnerId ?? null, model: b.agent.model?.trim() || null, ...(connectionId ? { connectionId } : {}) };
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
  const b = await body<{ spec: string; baseVersion: number }>(c);
  if (!b.spec?.trim()) return send({ error: "spec_required" }, 400);
  if (b.spec.length > 100_000) return send({ error: "too_long", detail: "Specs are limited to 100,000 characters" }, 413);
  const base = Number.isInteger(b.baseVersion) ? b.baseVersion : undefined;
  return call(() => hubStub(c.env, c.get("account").id).codingEditSpec(c.get("account").id, c.req.param("id"), b.spec!, base));
});

/** Ask the agent for a change to the spec: a selected passage, or the whole document. Returns a suggestion. */
codingApi.post("/coding/tasks/:id/spec/suggest", async (c) => {
  const b = await body<{ instruction: string; selection: { text: string; before?: string; after?: string } | null }>(c);
  const instruction = String(b.instruction ?? "").trim().slice(0, 2000);
  if (!instruction) return send({ error: "instruction_required" }, 400);
  const sel = b.selection && typeof b.selection.text === "string" && b.selection.text.trim() ? { text: b.selection.text.slice(0, 20_000), before: String(b.selection.before ?? "").slice(-500), after: String(b.selection.after ?? "").slice(0, 500) } : null;
  return call(() => hubStub(c.env, c.get("account").id).codingSuggestSpec(c.get("account").id, c.req.param("id"), { instruction, selection: sel }));
});
codingApi.post("/coding/tasks/:id/approve", (c) => call(() => hubStub(c.env, c.get("account").id).codingApprove(c.get("account").id, c.req.param("id"))));
codingApi.post("/coding/tasks/:id/changes", async (c) => {
  const b = await body<{ feedback: string }>(c);
  if (!b.feedback?.trim()) return send({ error: "feedback_required" }, 400);
  return call(() => hubStub(c.env, c.get("account").id).codingChanges(c.get("account").id, c.req.param("id"), b.feedback!.slice(0, 20_000)));
});
codingApi.post("/coding/tasks/:id/retry", (c) => call(() => hubStub(c.env, c.get("account").id).codingRetry(c.get("account").id, c.req.param("id"))));
codingApi.post("/coding/tasks/:id/cancel", (c) => call(() => hubStub(c.env, c.get("account").id).codingCancel(c.get("account").id, c.req.param("id"))));

// ------------------------------------------------------------------- pipeline v2 tasks

const taskStub = (env: Env, taskId: string) => env.TASK.get(env.TASK.idFromName(taskId));

/** The task, if it's this account's and run by v2. */
async function ownTask(env: Env, accountId: string, taskId: string): Promise<boolean> {
  return !!(await env.DB.prepare(`SELECT 1 FROM tasks WHERE id = ? AND account_id = ? AND kind = 'spec_to_pr' AND pipeline = 'v2'`).bind(taskId, accountId).first());
}

/** The snapshot plus the events after `after` (at most 128; further behind, a fresh snapshot). */
codingApi.get("/coding/v2/tasks/:id", async (c) => {
  if (!(await ownTask(c.env, c.get("account").id, c.req.param("id")))) return send({ error: "not_found" }, 404);
  const after = c.req.query("after");
  return send(await taskStub(c.env, c.req.param("id")).snapshot(after !== undefined && /^\d+$/.test(after) ? Number(after) : undefined));
});

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** A person's command. Idempotent by `commandId` (a retried click doesn't run twice). */
codingApi.post("/coding/v2/tasks/:id/commands", async (c) => {
  if (!(await ownTask(c.env, c.get("account").id, c.req.param("id")))) return send({ error: "not_found" }, 404);
  const b = (await body<Record<string, unknown>>(c)) as Record<string, unknown>;
  const type = String(b.type ?? "") as CommandBody["type"];
  if (!USER_COMMANDS.includes(type)) return send({ error: "unknown_command" }, 400);
  let cmd: CommandBody;
  switch (type) {
    case "spec.edit":
      if (!str(b.spec, 100_000).trim()) return send({ error: "spec_required" }, 400);
      if (typeof b.spec === "string" && b.spec.length > 100_000) return send({ error: "too_long", detail: "Specs are limited to 100,000 characters" }, 413);
      cmd = { type, spec: str(b.spec, 100_000), baseVersion: Number.isInteger(b.baseVersion) ? (b.baseVersion as number) : -1 };
      break;
    case "question.answer":
      cmd = { type, questionId: str(b.questionId, 40), ...(b.skip ? { skip: true } : { answer: str(b.answer, 4000) }) };
      break;
    case "spec.request_changes":
    case "pr.request_changes":
      if (!str(b.feedback, 20_000).trim()) return send({ error: "feedback_required" }, 400);
      cmd = { type, feedback: str(b.feedback, 20_000) };
      break;
    case "builder.set": {
      const sel = b.builder as { connectionId?: unknown; model?: unknown } | null | undefined;
      if (!sel) {
        cmd = { type, builder: null };
        break;
      }
      const conn = await getConnection(c.env, c.get("account").id, str(sel.connectionId, 64));
      if (!conn || conn.disabled) return send({ error: "unknown_connection", detail: "That connection isn't set up on this account" }, 400);
      if (!str(sel.model, 200).trim()) return send({ error: "model_required" }, 400);
      cmd = { type, builder: { connectionId: conn.id, model: str(sel.model, 200) } };
      break;
    }
    default:
      cmd = { type } as CommandBody;
  }
  const commandId = typeof b.commandId === "string" && /^[\w-]{8,80}$/.test(b.commandId) ? `web:${b.commandId}` : undefined;
  const r = await taskStub(c.env, c.req.param("id")).command({ ...cmd, ...(commandId ? { id: commandId } : {}) });
  if (r.status === "refused") {
    const m = /^\[(\w+)\] (.*)$/s.exec(r.error ?? "");
    return send({ error: m?.[1] ?? "refused", detail: m?.[2] ?? r.error, receipt: r }, 409);
  }
  return send({ receipt: r });
});

/** The diff for the Changes tab: all changes, the latest turn, one turn, or one commit (03 §6.2). */
codingApi.get("/coding/v2/tasks/:id/diff", async (c) => {
  const a = c.get("account");
  if (!(await ownTask(c.env, a.id, c.req.param("id")))) return send({ error: "not_found" }, 404);
  const s = (await taskStub(c.env, c.req.param("id")).snapshot(Number.MAX_SAFE_INTEGER)).task as TaskState | null;
  if (!s) return send({ error: "not_found" }, 404);
  const project = await getProject(c.env, a.id, s.projectId);
  const repo = project ? parseCoding(project as never).repo : null;
  if (!repo) return send({ error: "no_repo" }, 400);
  const source = c.req.query("source") ?? "all";
  const commits = s.turns.filter((t) => t.sha && (t.purpose === "build" || t.purpose === "fix" || t.purpose === "rebase") && t.status === "completed");
  let base = s.config.baseBranch;
  let head = s.pr?.headSha ?? commits.at(-1)?.sha ?? s.config.branch;
  if (source === "latest" || source.startsWith("turn:")) {
    const i = source === "latest" ? commits.length - 1 : commits.findIndex((t) => t.id === source.slice(5));
    if (i < 0) return send({ error: "no_such_turn" }, 404);
    head = commits[i].sha!;
    base = i > 0 ? commits[i - 1].sha! : s.config.baseBranch;
  } else if (source.startsWith("commit:")) {
    const sha = source.slice(7);
    if (!/^[0-9a-f]{7,40}$/.test(sha)) return send({ error: "bad_commit" }, 400);
    head = sha;
    base = `${sha}~1`;
  }
  try {
    const diff = await scm(c.env).compare(repo.installationId, repo.fullName, base, head, 2_000_000);
    return send({ source, base, head, diff, turns: commits.map((t) => ({ id: t.id, sha: t.sha, purpose: t.purpose, summary: t.summary ?? null })) });
  } catch (err) {
    return send({ error: "github", detail: (err as Error).message }, 502);
  }
});

codingApi.get("/runners", async (c) => send(await hubStub(c.env, c.get("account").id).runners(c.get("account").id)));

/** `shipwith runner` registers this machine once (with your CLI sign-in) and gets its own credential. */
codingApi.post("/runners", async (c) => {
  const b = await body<{ name: string; platform: string }>(c);
  const name = String(b.name ?? "").replace(/[^\w.\- ]/g, "").trim().slice(0, 80) || "runner";
  return send(await registerRunner(c.env, c.get("account").id, name, String(b.platform ?? "").replace(/[^\w.\- ]/g, "").slice(0, 40)), 201);
});

/** Forget a runner: its credential is revoked and its live connection closed. */
codingApi.delete("/runners/:id", async (c) => {
  const id = c.req.param("id");
  await revokeRunner(c.env, c.get("account").id, id);
  await hubStub(c.env, c.get("account").id).forgetRunner(c.get("account").id, id);
  return send({ ok: true });
});

// =================================================================== public

export const codingPublic = new Hono<AppEnv>();

const runnerSecret = (c: Context) => {
  const h = c.req.header("authorization");
  return h?.startsWith("Bearer ") ? h.slice(7).trim() : null;
};

/** A runner trades its secret (in a header) for a 30-second, single-use socket ticket. */
codingPublic.post("/api/runner/ticket", async (c) => {
  const r = await runnerForSecret(c.env, runnerSecret(c));
  if (!r) return c.json({ error: "unauthorized" }, 401);
  return send(await issueSocketTicket(c.env, { accountId: r.accountId, client: "runner", runnerId: r.runnerId }));
});

/** The runner socket. Its runner id comes from the credential, never from the client. */
codingPublic.get("/api/runner", async (c) => {
  if (c.req.query("token")) return c.text("This version of the shipwith CLI is too old. Update it: npx shipwith@latest runner", 426);
  const t = await redeemSocketTicket(c.env, c.req.query("ticket"), ["runner"]);
  if (!t?.runnerId) return c.text("unauthorized", 401);
  const req = new Request(c.req.raw);
  req.headers.set("x-shipwith-account", t.accountId);
  req.headers.set("x-shipwith-client", "runner");
  req.headers.set("x-shipwith-runner", t.runnerId);
  return hubStub(c.env, t.accountId).fetch(req);
});

/** Reads a request body, refusing more than `limit` bytes whatever Content-Length claims. */
async function readCapped(req: Request, limit: number): Promise<Uint8Array | null> {
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const ch of chunks) {
    out.set(ch, at);
    at += ch.byteLength;
  }
  return out;
}

/** A runner's build output for a managed deploy (too big for the socket): only for a job sent to it. */
codingPublic.post("/api/runner/artifacts/:jobId", async (c) => {
  const r = await runnerForSecret(c.env, runnerSecret(c));
  if (!r) return c.json({ error: "unauthorized" }, 401);
  const jobId = c.req.param("jobId");
  if (!/^job_[a-z0-9]+$/i.test(jobId)) return send({ error: "bad_job" }, 400);
  const len = Number(c.req.header("content-length") ?? NaN);
  if (!Number.isFinite(len)) return send({ error: "length_required" }, 411);
  if (len > ARTIFACT_LIMIT) return send({ error: "too_large" }, 413);
  if (!(await hubStub(c.env, r.accountId).jobSentTo(jobId, r.runnerId))) return send({ error: "not_your_job" }, 403);
  const bytes = await readCapped(c.req.raw, ARTIFACT_LIMIT);
  if (!bytes) return send({ error: "too_large" }, 413);
  const key = `coding-artifacts/${r.accountId}/${jobId}.json`;
  await c.env.FILES.put(key, bytes, { httpMetadata: { contentType: "application/json" } });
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


/** GitHub sends the browser back here after the app is installed (or its repos changed). */
codingPublic.get("/api/github/callback", async (c) => {
  const base = c.env.PUBLIC_URL.replace(/\/$/, "");
  const accountId = await readInstallState(c.env, c.req.query("state"));
  const installationId = c.req.query("installation_id");
  if (!accountId || !installationId || !/^\d+$/.test(installationId)) return c.redirect(`${base}/app/connect?github=error`);
  try {
    await saveInstallation(c.env, accountId, installationId, c.req.query("code") ?? "");
  } catch (err) {
    if (err instanceof InstallationError) {
      console.warn("github install refused", err.code, installationId);
      return c.redirect(`${base}/app/connect?github=${err.code === "taken" ? "taken" : "unverified"}`);
    }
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
    // Uninstalled or suspended: stop acting on it (a re-install links it again, verified).
    if (ev.action === "deleted" || ev.action === "suspend") await removeInstallation(c.env, installationId);
    return c.json({ ok: true });
  }
  const accountId = installationId ? await accountForInstallation(c.env, installationId) : null;
  if (!accountId) return c.json({ ok: true });
  // Processed before replying, once per delivery: on failure GitHub redelivers and it's tried again.
  const delivery = c.req.header("x-github-delivery");
  try {
    const work = () => hubStub(c.env, accountId).scmEvent(accountId, ev);
    if (delivery && /^[\w-]{8,64}$/.test(delivery)) {
      if ((await once(c.env, `gh:${delivery}`, work)) === "duplicate") return c.json({ ok: true, duplicate: true });
    } else await work();
  } catch (err) {
    console.error("github webhook", err);
    return c.json({ error: "retry" }, 500);
  }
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
