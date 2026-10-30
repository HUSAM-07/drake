// Parsing what a runner sends. A runner is code on someone's machine: every field is checked for
// shape and size before the server stores, broadcasts or acts on it.
//
// Protocol v4 opened the agent list: any `driver[:flavor]` id is accepted and flagged when this
// server doesn't support it (instead of dropping the socket), so a new driver needs a CLI release,
// not a protocol bump. A v3 `hello.drivers` is mapped to the same shape.
import type { AgentEvent } from "./adapters/agent";
import type { DriverId } from "./adapters/agent";
import type { JobResult, RunnerAgent, RunnerDriver, RunnerMessage } from "./coding";
import { redact } from "./runtime/failure";
import { DRIVER_ID } from "./runtime/ids";
import { agentProbe, driverStatus } from "./runtime/probes";
import { defaultRuntime, type RuntimeRegistry } from "./runtime/registry";
import type { AuthState, FailureReason, Model, ModelTier, RunFailure, UsageLimits } from "./runtime/types";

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
/** Agents one runner may report, and models per agent. */
const MAX_AGENTS = 32;
const MAX_MODELS = 200;

let registry: RuntimeRegistry | null = null;
/** Whether this server version supports a reported id. */
export const supportedAgent = (id: string) => (registry ??= defaultRuntime()).isKnown(id);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.length <= max ? v : null);

function jobIds(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > RUNNER_LIMITS.active) return null;
  return v.every((x) => typeof x === "string" && JOB_ID.test(x)) ? (v as string[]) : null;
}

/** v3: `[{ id, status }]`. Unknown ids are no longer fatal: they come back as unsupported agents. */
function driversV3(v: unknown): RunnerAgent[] | null {
  if (!Array.isArray(v) || v.length > MAX_AGENTS) return null;
  const out: RunnerAgent[] = [];
  for (const d of v) {
    if (!isObj(d) || typeof d.id !== "string" || !DRIVER_ID.test(d.id) || !isObj(d.status)) return null;
    const s = d.status;
    const status = { installed: s.installed === true, version: str(s.version, 80), signedIn: typeof s.signedIn === "boolean" ? s.signedIn : null, account: str(s.account, 120) };
    out.push({ ...agentProbe(d.id, status), supported: supportedAgent(d.id) });
  }
  return out;
}

const AUTH: AuthState[] = ["authenticated", "unauthenticated", "unknown"];
const WINDOW_KINDS = ["session", "weekly", "monthly", "budget", "other"];
const TIERS: ModelTier[] = ["frontier", "strong", "fast"];
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function usage(v: unknown): UsageLimits | null {
  if (!isObj(v) || !Array.isArray(v.windows) || v.windows.length > 8) return null;
  const windows: UsageLimits["windows"] = [];
  for (const w of v.windows) {
    if (!isObj(w) || !str(w.id, 40) || !WINDOW_KINDS.includes(w.kind as string) || str(w.label, 80) === null || num(w.usedPercent) === null) return null;
    windows.push({ id: w.id as string, kind: w.kind as UsageLimits["windows"][number]["kind"], label: w.label as string, usedPercent: Math.max(0, Math.min(100, w.usedPercent as number)), ...(num(w.resetsAt) !== null ? { resetsAt: w.resetsAt as number } : {}) });
  }
  return { checkedAt: num(v.checkedAt) ?? Date.now(), windows };
}

function models(v: unknown): Model[] | null {
  if (!Array.isArray(v) || v.length > MAX_MODELS) return null;
  const out: Model[] = [];
  for (const m of v) {
    const id = isObj(m) ? str(m.id, 200) : null;
    if (!id || !isObj(m)) return null;
    out.push({
      id,
      label: str(m.label, 120) ?? id,
      vendor: str(m.vendor, 40) ?? "other",
      tier: TIERS.includes(m.tier as ModelTier) ? (m.tier as ModelTier) : "strong",
      ...(num(m.contextWindow) !== null ? { contextWindow: m.contextWindow as number } : {}),
    });
  }
  return out;
}

/** v4: `AgentProbe[]`, every field checked and capped. */
function agentsV4(v: unknown): RunnerAgent[] | null {
  if (!Array.isArray(v) || v.length > MAX_AGENTS) return null;
  const out: RunnerAgent[] = [];
  for (const a of v) {
    if (!isObj(a) || typeof a.id !== "string" || !DRIVER_ID.test(a.id) || typeof a.installed !== "boolean" || !AUTH.includes(a.auth as AuthState)) return null;
    const acct = isObj(a.account) ? { ...(str(a.account.email, 120) ? { email: a.account.email as string } : {}), ...(str(a.account.plan, 60) ? { plan: a.account.plan as string } : {}), ...(str(a.account.org, 120) ? { org: a.account.org as string } : {}) } : null;
    const u = a.usage === undefined || a.usage === null ? null : usage(a.usage);
    const ms = a.models === undefined ? undefined : models(a.models);
    if (ms === null) return null;
    out.push({ id: a.id, installed: a.installed, version: str(a.version, 80), auth: a.auth as AuthState, account: acct, ...(u ? { usage: u } : {}), ...(ms ? { models: ms } : {}), supported: supportedAgent(a.id) });
  }
  return out;
}

/** The known agents in v3's DriverStatus shape (what older server code and web builds read). */
export const knownDrivers = (agents: RunnerAgent[]): RunnerDriver[] => agents.filter((a) => DRIVERS.includes(a.id as DriverId)).map((a) => ({ id: a.id as DriverId, status: driverStatus(a) }));

const REASONS: FailureReason[] = ["usage_limit", "unauthenticated", "provider_error", "transport_error", "permission_error", "validation_error", "not_installed", "unknown"];

function failure(v: unknown): RunFailure | null {
  if (!isObj(v) || !REASONS.includes(v.reason as FailureReason) || typeof v.message !== "string") return null;
  return { reason: v.reason as FailureReason, message: redact(v.message.slice(0, 2000)), retryable: v.retryable === true, ...(num(v.resetAt) !== null ? { resetAt: v.resetAt as number } : {}) };
}

function result(v: unknown): JobResult | null {
  if (!isObj(v) || typeof v.ok !== "boolean") return null;
  const r: JobResult = { ok: v.ok };
  if (v.error !== undefined) r.error = redact(String(v.error).slice(0, 4000));
  if (v.failure !== undefined) {
    const f = failure(v.failure);
    if (f) r.failure = f;
  }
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
  // Pipeline v2 verify: each check's result, bounded (a malformed list fails the whole result,
  // so a red check can never read as "no checks").
  if (v.checks !== undefined) {
    if (!Array.isArray(v.checks) || v.checks.length > 20) return null;
    const checks = [];
    for (const c of v.checks) {
      if (!isObj(c) || typeof c.name !== "string" || typeof c.command !== "string" || !Number.isInteger(c.exitCode)) return null;
      checks.push({ name: c.name.slice(0, 120), command: c.command.slice(0, 1000), exitCode: c.exitCode as number, durationMs: Math.max(0, Number(c.durationMs) || 0), tail: redact(String(c.tail ?? "").slice(-16_000)) });
    }
    r.checks = checks;
  }
  if (v.diffStat !== undefined) r.diffStat = String(v.diffStat).slice(0, 8000);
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
      const agents = m.agents !== undefined ? agentsV4(m.agents) : driversV3(m.drivers);
      const active = jobIds(m.active ?? []);
      if (typeof m.protocol !== "number" || name === null || platform === null || version === null || !agents || !active) return null;
      return { type: "hello", protocol: m.protocol, name, platform, version, drivers: knownDrivers(agents), agents, active };
    }
    case "status": {
      const agents = agentsV4(m.agents);
      return agents ? { type: "status", agents } : null;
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
