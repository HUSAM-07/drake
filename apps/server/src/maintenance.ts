// The maintenance cron (every 15 minutes): sends due email digests, repairs state a lost message
// could leave behind, and keeps tables that only grow from growing forever. Every step is bounded and safe to repeat.
import { sendDigests } from "./email";
import type { Env } from "./env";

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

export async function runMaintenance(env: Env, now = Date.now()): Promise<{ reconciled: number; digests: number; pruned: Record<string, number> }> {
  const reconciled = await reconcileStuckTasks(env, now);
  const digests = await sendDigests(env, now).catch((err) => {
    console.error("email digests failed", err);
    return 0;
  });
  const pruned: Record<string, number> = {};
  const prune = async (name: string, sql: string, ...binds: unknown[]) => {
    const r = await env.DB.prepare(sql).bind(...binds).run();
    pruned[name] = r.meta.changes ?? 0;
  };
  await prune("inbound_seen", `DELETE FROM inbound_seen WHERE created_at < ?`, now - 14 * DAY);
  await prune("socket_tickets_used", `DELETE FROM socket_tickets_used WHERE expires_at < ?`, now - MIN);
  await prune("oauth_callbacks", `DELETE FROM oauth_callbacks WHERE expires_at < ?`, now);
  await prune("cli_logins", `DELETE FROM cli_logins WHERE expires_at < ?`, now);
  await prune("notifications", `DELETE FROM notifications WHERE read_at IS NOT NULL AND created_at < ?`, now - 30 * DAY);
  await prune("runner_credentials", `DELETE FROM runner_credentials WHERE revoked_at IS NOT NULL AND revoked_at < ?`, now - 30 * DAY);
  await prune("tokens", `DELETE FROM tokens WHERE expires_at IS NOT NULL AND expires_at < ?`, now);
  return { reconciled, digests, pruned };
}

/**
 * A board task stays "running" until its agent reports back. If that report was lost (and the
 * agent's own outbox gave up), the agent would never get its next task. Ask the agent; if it has
 * no run for the task, fail it so the queue moves on.
 */
async function reconcileStuckTasks(env: Env, now: number): Promise<number> {
  const stuck = await env.DB.prepare(
    `SELECT id, account_id, bot_id FROM tasks WHERE status = 'running' AND kind = 'task' AND bot_id IS NOT NULL AND started_at < ? ORDER BY started_at LIMIT 50`,
  )
    .bind(now - 30 * MIN)
    .all<{ id: string; account_id: string; bot_id: string }>();
  let n = 0;
  for (const t of stuck.results ?? []) {
    const active = await env.BOT.get(env.BOT.idFromName(t.bot_id))
      .taskActive(t.id)
      .catch(() => true); // unsure: leave it for the next pass
    if (active) continue;
    await env.HUB.get(env.HUB.idFromName(t.account_id)).taskFinished(t.account_id, t.id, { status: "failed", cost: 0, runId: "", summary: "The agent's run ended without reporting back. Retry the task." });
    n++;
  }
  return n;
}
