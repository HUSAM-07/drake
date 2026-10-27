// Projects and Delegate-board tasks: D1 row mapping and queries. The state machine that moves
// tasks between agents lives in the AccountHub Durable Object (do/hub.ts), so changes for one
// account are serialised and two clicks can never start two tasks on the same agent.
import { isModelProvider } from "@shipwith/core";
import { slugify, type Project, type Task } from "@shipwith/core";
import type { Env } from "./env";

export interface ProjectRow {
  id: string;
  account_id: string;
  name: string;
  slug: string;
  emoji: string;
  color: string;
  description: string;
  default_model: string | null;
  default_provider?: string | null;
  auto_assign: number;
  supabase_ref: string | null;
  position: number;
  created_at: number;
  archived_at: number | null;
}

export interface TaskRow {
  id: string;
  account_id: string;
  project_id: string;
  title: string;
  body: string;
  services: string;
  estimate_min: number;
  estimating: number;
  status: Task["status"];
  bot_id: string | null;
  position: number;
  run_id: string | null;
  cost: number | null;
  summary: string | null;
  created_by: string;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
}

export const toProject = (r: ProjectRow): Project => ({
  id: r.id,
  name: r.name,
  slug: r.slug,
  emoji: r.emoji,
  color: r.color,
  description: r.description,
  defaultModel: r.default_model,
  defaultProvider: isModelProvider(r.default_provider) ? r.default_provider : null,
  autoAssign: !!r.auto_assign,
  supabaseRef: r.supabase_ref,
  position: r.position,
  createdAt: r.created_at,
});

export const toTask = (r: TaskRow): Task => ({
  id: r.id,
  projectId: r.project_id,
  title: r.title,
  body: r.body,
  services: JSON.parse(r.services || "[]"),
  estimateMin: r.estimate_min,
  estimating: !!r.estimating,
  status: r.status,
  botId: r.bot_id,
  position: r.position,
  runId: r.run_id,
  cost: r.cost,
  summary: r.summary,
  createdBy: r.created_by,
  createdAt: r.created_at,
  startedAt: r.started_at,
  finishedAt: r.finished_at,
});

export async function getProject(env: Env, accountId: string, projectId: string): Promise<ProjectRow | null> {
  return env.DB.prepare(`SELECT * FROM projects WHERE id = ? AND account_id = ? AND archived_at IS NULL`).bind(projectId, accountId).first<ProjectRow>();
}

/** Look a project up by id, slug or (case-insensitive) name; agents refer to projects by name. */
export async function findProject(env: Env, accountId: string, ref: string): Promise<ProjectRow | null> {
  return env.DB.prepare(`SELECT * FROM projects WHERE account_id = ? AND archived_at IS NULL AND (id = ? OR slug = ? OR lower(name) = lower(?)) LIMIT 1`)
    .bind(accountId, ref, slugify(ref), ref)
    .first<ProjectRow>();
}

export async function listProjects(env: Env, accountId: string): Promise<ProjectRow[]> {
  const rows = await env.DB.prepare(`SELECT * FROM projects WHERE account_id = ? AND archived_at IS NULL ORDER BY position, created_at`).bind(accountId).all<ProjectRow>();
  return rows.results ?? [];
}

/** A free slug for a new project name ("acme-webapp", "acme-webapp-2", …). */
export async function uniqueSlug(env: Env, accountId: string, name: string): Promise<string> {
  const base = slugify(name) || "project";
  for (let i = 1; ; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    const taken = await env.DB.prepare(`SELECT 1 FROM projects WHERE account_id = ? AND slug = ?`).bind(accountId, slug).first();
    if (!taken) return slug;
  }
}

/**
 * Before projects existed, the sidebar grouped bots by a free-text "section". The first time an
 * account loads its projects, each section becomes a project and its bots move into it.
 */
export async function migrateSections(env: Env, accountId: string): Promise<void> {
  const rows = await env.DB.prepare(`SELECT DISTINCT section FROM bots WHERE account_id = ? AND section IS NOT NULL AND section != '' AND project_id IS NULL`)
    .bind(accountId)
    .all<{ section: string }>();
  for (const { section } of rows.results ?? []) {
    let project = await env.DB.prepare(`SELECT * FROM projects WHERE account_id = ? AND lower(name) = lower(?) AND archived_at IS NULL`).bind(accountId, section).first<ProjectRow>();
    if (!project) {
      const id = `prj_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
      await env.DB.prepare(`INSERT INTO projects (id, account_id, name, slug, created_at) VALUES (?, ?, ?, ?, ?)`)
        .bind(id, accountId, section, await uniqueSlug(env, accountId, section), Date.now())
        .run();
      project = { id } as ProjectRow;
    }
    await env.DB.prepare(`UPDATE bots SET project_id = ? WHERE account_id = ? AND section = ? AND project_id IS NULL`).bind(project.id, accountId, section).run();
  }
}

/** Tasks shown on a board: everything open, plus what finished in the last 24 hours. */
export async function boardTasks(env: Env, projectId: string): Promise<Task[]> {
  const rows = await env.DB.prepare(
    `SELECT * FROM tasks WHERE project_id = ? AND kind = 'task' AND (status IN ('unassigned','queued','running') OR finished_at > ?) ORDER BY position, created_at`,
  )
    .bind(projectId, Date.now() - 24 * 3600_000)
    .all<TaskRow>();
  return (rows.results ?? []).map(toTask);
}
