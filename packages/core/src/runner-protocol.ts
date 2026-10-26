// Parsing what a runner sends. A runner is code on someone's machine: every field is checked for
// shape and size before the server stores, broadcasts or acts on it.
import type { AgentEvent } from "./adapters/agent";
import type { DriverId } from "./adapters/agent";
import type { JobResult, RunnerDriver, RunnerMessage } from "./coding";

export const RUNNER_LIMITS = {
  /** One WebSocket frame. */
  message: 300 * 1024,
  /** One agent event, serialised. */
  event: 16 * 1024,
  /** Events stored per job; later ones are dropped. */
  eventsPerJob: 2000,
  /** A result's text (the spec, or the summary that becomes the PR body). */
  text: 200 * 1024,
  /** Jobs a runner can hold at once (running + queued on the machine). */
  active: 32,
};

const JOB_ID = /^job_[A-Za-z0-9]{6,40}$/;
const SHA = /^[0-9a-f]{40}$/;
/** Agent session ids (Claude, Codex) are UUID-like; never anything git or a shell could misread. */
const SESSION = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const DRIVERS: DriverId[] = ["claude-code", "codex", "shipwith"];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.length <= max ? v : null);

function jobIds(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > RUNNER_LIMITS.active) return null;
  return v.every((x) => typeof x === "string" && JOB_ID.test(x)) ? (v as string[]) : null;
}

function drivers(v: unknown): RunnerDriver[] | null {
  if (!Array.isArray(v) || v.length > 8) return null;
  const out: RunnerDriver[] = [];
  for (const d of v) {
    if (!isObj(d) || !DRIVERS.includes(d.id as DriverId) || !isObj(d.status)) return null;
    const s = d.status;
    out.push({
      id: d.id as DriverId,
      status: {
        installed: s.installed === true,
        version: str(s.version, 80),
        signedIn: typeof s.signedIn === "boolean" ? s.signedIn : null,
        account: str(s.account, 120),
      },
    });
  }
  return out;
}

function result(v: unknown): JobResult | null {
  if (!isObj(v) || typeof v.ok !== "boolean") return null;
  const r: JobResult = { ok: v.ok };
  if (v.error !== undefined) r.error = String(v.error).slice(0, 4000);
  if (v.text !== undefined) {
    if (typeof v.text !== "string" || v.text.length > RUNNER_LIMITS.text) return null;
    r.text = v.text;
  }
  if (v.sha !== undefined) {
    if (typeof v.sha !== "string" || !SHA.test(v.sha)) return null;
    r.sha = v.sha;
  }
  if (v.sessionId !== undefined && v.sessionId !== null) {
    if (typeof v.sessionId !== "string" || !SESSION.test(v.sessionId)) return null;
    r.sessionId = v.sessionId;
  }
  if (v.changedFiles !== undefined) r.changedFiles = Math.max(0, Math.min(1_000_000, Number(v.changedFiles) || 0));
  if (v.artifactKey !== undefined) {
    if (typeof v.artifactKey !== "string" || !/^coding-artifacts\/[A-Za-z0-9_]+\/job_[A-Za-z0-9]+\.json$/.test(v.artifactKey)) return null;
    r.artifactKey = v.artifactKey;
  }
  if (v.deploy !== undefined) {
    const d = v.deploy;
    if (!isObj(d) || !["ready", "building", "failed"].includes(d.status as string)) return null;
    const url = d.url === null || d.url === undefined ? null : str(d.url, 500);
    if (url && !/^https:\/\//.test(url)) return null;
    r.deploy = { status: d.status as "ready" | "building" | "failed", url, detail: d.detail === undefined ? undefined : String(d.detail).slice(0, 2000) };
  }
  if (isObj(v.usage)) {
    const u = v.usage;
    r.usage = { tokensIn: Number(u.tokensIn) || 0, tokensOut: Number(u.tokensOut) || 0, cachedTokens: Number(u.cachedTokens) || 0, costUsd: typeof u.costUsd === "number" ? u.costUsd : null };
  }
  // Inline build artifacts are for the cloud host only; a runner uploads through /api/runner/artifacts.
  return r;
}

/** A runner message, or null if it's malformed or too big. Never throws. */
export function parseRunnerMessage(raw: string | ArrayBuffer): RunnerMessage | null {
  const text = typeof raw === "string" ? raw : new TextDecoder().decode(raw);
  if (text.length > RUNNER_LIMITS.message) return null;
  let m: unknown;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(m)) return null;
  switch (m.type) {
    case "hello": {
      const name = str(m.name, 80);
      const platform = str(m.platform, 40);
      const version = str(m.version, 40);
      const ds = drivers(m.drivers);
      const active = jobIds(m.active ?? []);
      if (typeof m.protocol !== "number" || name === null || platform === null || version === null || !ds || !active) return null;
      return { type: "hello", protocol: m.protocol, name, platform, version, drivers: ds, active };
    }
    case "heartbeat": {
      const active = jobIds(m.active);
      return active ? { type: "heartbeat", active } : null;
    }
    case "event": {
      if (typeof m.jobId !== "string" || !JOB_ID.test(m.jobId) || !isObj(m.event) || typeof m.event.type !== "string") return null;
      if (JSON.stringify(m.event).length > RUNNER_LIMITS.event) return null;
      return { type: "event", jobId: m.jobId, event: m.event as unknown as AgentEvent };
    }
    case "result": {
      if (typeof m.jobId !== "string" || !JOB_ID.test(m.jobId)) return null;
      const r = result(m.result);
      return r ? { type: "result", jobId: m.jobId, result: r } : null;
    }
    default:
      return null;
  }
}
