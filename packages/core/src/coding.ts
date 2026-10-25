// Spec → PR → deploy: the coding pipeline's stages, the jobs the server sends to wherever the agent
// runs (the user's own machine through the shipwith CLI runner, or their cloud Computer), and the
// one function both hosts run for a job. The server keeps the state machine (AccountHub) and does
// what needs our credentials (opening the PR, managed deploys); hosts do what needs the code.
import { collectTurn, type AgentEvent, type DriverId, type DriverRegistry, type DriverStatus } from "./adapters/agent";
import { buildArtifact } from "./adapters/build";
import type { BuildArtifact, DeployApp, DeployKind, DeployResult } from "./adapters/deploy";
import { cloudflareAccount } from "./adapters/deploy/cloudflare";
import { shq, type ProcessHost } from "./adapters/process";

export type CodingStage = "drafting_spec" | "spec_review" | "implementing" | "pr_review" | "merged" | "deploying" | "deployed" | "failed" | "cancelled";

export const STAGE_LABELS: Record<CodingStage, string> = {
  drafting_spec: "Writing spec",
  spec_review: "Spec review",
  implementing: "Implementing",
  pr_review: "PR review",
  merged: "Merged",
  deploying: "Deploying",
  deployed: "Deployed",
  failed: "Failed",
  cancelled: "Cancelled",
};

/** Which stage can follow which. Anything not listed is refused. */
const NEXT: Record<CodingStage, CodingStage[]> = {
  drafting_spec: ["spec_review", "failed", "cancelled"],
  spec_review: ["drafting_spec", "implementing", "cancelled"],
  implementing: ["pr_review", "failed", "cancelled"],
  pr_review: ["implementing", "merged", "cancelled"],
  merged: ["deploying", "deployed"],
  deploying: ["deployed", "failed"],
  deployed: [],
  // A failed step can be retried from the stage that failed.
  failed: ["drafting_spec", "implementing", "deploying", "cancelled"],
  cancelled: [],
};

export const canMove = (from: CodingStage, to: CodingStage) => NEXT[from].includes(to);
export const ACTIVE_STAGES: CodingStage[] = ["drafting_spec", "implementing", "deploying"];

export type AgentHost = "cloud" | "local";

export interface JobRepo {
  fullName: string;
  /** Plain clone URL (kept in the checkout's config). */
  cloneUrl: string;
  /** Clone URL with a short-lived token, used for fetch/push only. */
  authUrl: string;
  defaultBranch: string;
}

interface JobBase {
  jobId: string;
  taskId: string;
  repo: JobRepo;
  branch: string;
}

export interface AgentJob extends JobBase {
  op: "spec" | "build";
  driver: DriverId;
  prompt: string;
  resume: string | null;
  model: string | null;
  commitMessage?: string;
  /** shipwith driver only: the API key and model, resolved when the job is sent. */
  llm?: { apiKey: string; baseUrl: string; model: string } | null;
}
/** Build the app at a commit into an artifact for a managed deploy. */
export interface ArtifactJob extends JobBase {
  op: "artifact";
  ref: string;
}
/** Deploy to the user's own Cloudflare account, next to the code. */
export interface DeployJob extends JobBase {
  op: "deploy";
  ref: string;
  mode: "preview" | "promote";
  app: DeployApp;
  prNumber: number | null;
  vars: Record<string, string>;
  previewUrl: string | null;
  /** apiToken null: the runner's own `wrangler login`. */
  cloudflare: { apiToken: string | null; accountId: string | null };
}
export type CodingJob = AgentJob | ArtifactJob | DeployJob;

export interface JobResult {
  ok: boolean;
  /** Where a host stored the artifact (R2 key), instead of sending it inline. */
  artifactKey?: string;
  error?: string;
  sessionId?: string | null;
  text?: string;
  sha?: string;
  changedFiles?: number;
  artifact?: BuildArtifact;
  deploy?: DeployResult;
  usage?: { tokensIn: number; tokensOut: number; cachedTokens: number; costUsd: number | null } | null;
}

// ------------------------------------------------------------------ project + task shapes

export interface ProjectRepo {
  provider: "github";
  fullName: string;
  installationId: string;
  defaultBranch: string;
  cloneUrl: string;
  htmlUrl: string;
  private: boolean;
}

export interface ProjectAgent {
  driver: DriverId;
  host: AgentHost;
  /** local: the runner to use (null = any connected runner that has the driver). */
  runnerId: string | null;
  model: string | null;
}

export interface ProjectDeploy {
  kind: DeployKind | "none";
}

export interface ProjectCoding {
  repo: ProjectRepo | null;
  agent: ProjectAgent | null;
  deploy: ProjectDeploy;
  /** Managed deploys: the app's label under the apps domain. */
  appSlug: string | null;
}

export interface CodingTask {
  id: string;
  projectId: string;
  title: string;
  body: string;
  stage: CodingStage;
  spec: string | null;
  branch: string | null;
  prNumber: number | null;
  prUrl: string | null;
  headSha: string | null;
  previewUrl: string | null;
  deployUrl: string | null;
  error: string | null;
  docs: { name: string; text: string }[];
  /** What the pipeline is waiting on right now, for the card ("Waiting for your runner"). */
  waiting: string | null;
  createdAt: number;
}

export interface CodingEvent {
  seq: number;
  jobId: string;
  purpose: JobPurpose;
  event: AgentEvent;
  at: number;
}

export type JobPurpose = "spec" | "build" | "preview" | "promote";

export interface RunnerInfo {
  id: string;
  name: string;
  platform: string;
  drivers: RunnerDriver[];
  connected: boolean;
  lastSeen: number;
}

// ------------------------------------------------------------------ runner protocol

export interface RunnerDriver {
  id: DriverId;
  status: DriverStatus;
}

/** Runner → server. */
export type RunnerMessage =
  | { type: "hello"; runnerId: string; name: string; platform: string; version: string; drivers: RunnerDriver[] }
  | { type: "event"; jobId: string; event: AgentEvent }
  | { type: "result"; jobId: string; result: JobResult };

/** Server → runner. */
export type ServerToRunner = { type: "job"; job: CodingJob } | { type: "cancel"; jobId: string } | { type: "probe" };

export const branchFor = (taskId: string, title: string) =>
  `shipwith/${
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "task"
  }-${taskId.slice(-6).toLowerCase()}`;

export function specPrompt(input: { repo: string; title: string; body: string; docs: { name: string; text: string }[]; feedback?: string | null; previous?: string | null }): string {
  if (input.feedback && input.previous) {
    return `Revise this spec for ${input.repo} with the reviewer's feedback. Don't change any files. Reply with the full revised spec in Markdown and nothing else.\n\nFeedback:\n${input.feedback}\n\nCurrent spec:\n${input.previous}`;
  }
  const docs = input.docs.length ? `\n\nDocuments the user attached:\n${input.docs.map((d) => `--- ${d.name} ---\n${d.text}`).join("\n\n")}` : "";
  return `Write a technical spec for a change to the repository ${input.repo}. Read whatever code you need first, but don't change any files.

Task: ${input.title}${input.body ? `\n\n${input.body}` : ""}${docs}

Write the spec in Markdown with these sections: Summary, Context, Changes (the files and what changes in each), Acceptance criteria, Test plan, Out of scope. Be specific to this codebase. Reply with the spec and nothing else.`;
}

export function buildPrompt(spec: string, feedback?: string | null): string {
  const extra = feedback ? `\n\nThe reviewer asked for these changes on the pull request:\n${feedback}` : "";
  return `Implement this approved spec in the repository. Make the changes, then run the project's tests or build if it has them and fix what fails. Don't commit, push or open a pull request: shipwith does that when you finish. When you're done, reply with a short summary of what you changed.${extra}

<spec>
${spec}
</spec>`;
}

/** Where a host keeps checkouts: one clone per repo, one git worktree per task. */
export const workPaths = (root: string, repo: string, taskId: string) => ({
  repoDir: `${root}/repos/${repo.replace("/", "__")}`,
  worktree: `${root}/worktrees/${taskId}`,
});

async function sh(host: ProcessHost, command: string, cwd?: string, timeoutMs = 5 * 60_000) {
  const r = await host.exec(command, { cwd, timeoutMs });
  if (r.exitCode !== 0) throw new Error(`${command.replace(/https:\/\/[^@\s]+@/g, "https://***@")}\n${(r.stderr || r.stdout).replace(/https:\/\/[^@\s]+@/g, "https://***@").slice(-1500)}`);
  return r.stdout.trim();
}

/** Clones or updates the repo and makes sure the task's worktree is on its branch. */
export async function prepareWorktree(host: ProcessHost, root: string, job: JobBase): Promise<string> {
  const { repoDir, worktree } = workPaths(root, job.repo.fullName, job.taskId);
  const { authUrl, cloneUrl, defaultBranch } = job.repo;
  if ((await host.exec(`test -d ${shq(`${repoDir}/.git`)}`)).exitCode !== 0) {
    await sh(host, `mkdir -p ${shq(`${root}/repos`)} ${shq(`${root}/worktrees`)} && git clone --quiet ${shq(authUrl)} ${shq(repoDir)}`, undefined, 10 * 60_000);
  } else {
    await sh(host, `git remote set-url origin ${shq(authUrl)} && git fetch --quiet --prune origin`, repoDir);
  }
  if ((await host.exec(`test -d ${shq(worktree)}`)).exitCode !== 0) {
    const remoteBranch = (await host.exec(`git rev-parse --verify --quiet ${shq(`refs/remotes/origin/${job.branch}`)}`, { cwd: repoDir })).exitCode === 0;
    await sh(host, `git worktree add --quiet -B ${shq(job.branch)} ${shq(worktree)} ${shq(`origin/${remoteBranch ? job.branch : defaultBranch}`)}`, repoDir);
  }
  await sh(host, `git remote set-url origin ${shq(cloneUrl)}`, repoDir);
  // Our build and deploy scratch files (.shipwith-build/, generated configs) never get committed.
  await sh(host, `f="$(git rev-parse --git-common-dir)/info/exclude"; mkdir -p "$(dirname "$f")"; grep -qx '.shipwith-\\*' "$f" 2>/dev/null || echo '.shipwith-*' >> "$f"`, repoDir);
  return worktree;
}

async function commitAndPush(host: ProcessHost, worktree: string, job: JobBase, message: string): Promise<{ sha: string; changedFiles: number }> {
  await sh(host, "git add -A", worktree);
  const dirty = (await host.exec("git diff --cached --quiet", { cwd: worktree })).exitCode !== 0;
  if (dirty) await sh(host, `git -c user.name=shipwith -c user.email=agent@shipwith.si commit --quiet -m ${shq(message)}`, worktree);
  const base = `origin/${job.repo.defaultBranch}`;
  const changed = Number((await host.exec(`git diff --name-only ${shq(base)}...HEAD | wc -l`, { cwd: worktree })).stdout.trim()) || 0;
  if (!changed) throw new Error("The agent finished without changing any files");
  await sh(host, `git push --quiet ${shq(job.repo.authUrl)} ${shq(`HEAD:refs/heads/${job.branch}`)}`, worktree, 5 * 60_000);
  return { sha: await sh(host, "git rev-parse HEAD", worktree), changedFiles: changed };
}

type HostCtx = { host: ProcessHost; root: string; drivers: DriverRegistry; emit: (e: AgentEvent) => void | Promise<void>; signal?: AbortSignal };

async function agentTurn(job: AgentJob, worktree: string, ctx: HostCtx): Promise<JobResult> {
  const driver = ctx.drivers.get(job.driver);
  if (!driver.capabilities.hosts.includes(ctx.host.kind) && ctx.host.kind !== "fake") throw new Error(`${driver.label} can't run on this host`);
  const session = driver.openSession({ host: ctx.host, cwd: worktree, resume: job.resume, model: job.model, approvals: "auto", llm: job.llm });
  ctx.signal?.addEventListener("abort", () => void session.interrupt());
  const turn = await collectTurn(session.runTurn({ prompt: job.prompt, mode: job.op === "spec" ? "plan" : "build" }), ctx.emit);
  await session.close();
  if (turn.status !== "completed") return { ok: false, error: turn.error ?? `The agent's turn ${turn.status}`, sessionId: session.sessionId, usage: turn.usage };
  if (job.op === "spec") return { ok: true, text: turn.result.trim(), sessionId: session.sessionId, usage: turn.usage };
  const pushed = await commitAndPush(ctx.host, worktree, job, job.commitMessage ?? "shipwith: implement spec");
  return { ok: true, text: turn.result.trim(), sessionId: session.sessionId, usage: turn.usage, ...pushed };
}

async function hostStep(job: ArtifactJob | DeployJob, worktree: string, ctx: HostCtx): Promise<JobResult> {
  await sh(ctx.host, `git fetch --quiet ${shq(job.repo.authUrl)} ${shq(job.ref)} && git checkout --quiet --detach FETCH_HEAD`, worktree);
  if (job.op === "artifact") {
    const artifact = await buildArtifact(ctx.host, worktree, (line) => ctx.emit({ type: "output.delta", itemId: "build", delta: `${line}\n` }));
    return { ok: true, artifact };
  }
  const target = cloudflareAccount(job.cloudflare);
  const dctx = { app: job.app, branch: job.branch, sha: job.ref, prNumber: job.prNumber, vars: job.vars, previewUrl: job.previewUrl, host: ctx.host, workdir: worktree };
  const deploy = job.mode === "preview" ? await target.preview(dctx) : await target.promote(dctx);
  return { ok: deploy.status !== "failed", deploy, ...(deploy.status === "failed" ? { error: deploy.detail } : {}) };
}

/** Runs one job on a host. Used by the CLI runner (node host) and the Computer (container host). */
export async function runCodingJob(job: CodingJob, ctx: HostCtx): Promise<JobResult> {
  try {
    const worktree = await prepareWorktree(ctx.host, ctx.root, job);
    if (job.op === "artifact" || job.op === "deploy") return await hostStep(job, worktree, ctx);
    return await agentTurn(job, worktree, ctx);
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
