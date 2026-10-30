// Roles: who does which job, as an ordered chain of connection + model. A run takes the first
// usable link; when that link hits a usage limit it fails over to the next (or waits for the reset,
// by policy) with a handoff instead of stalling a long spec-to-PR run on a five-hour window.
// Pure: the server supplies what it knows about each connection and the clock.
import type { AuthState, ModelSelection, RunFailure } from "./types";

export type RoleId = "spec.writer" | "spec.reviewers" | "code.builder" | "code.reviewers" | "chat" | "fast" | "background";
export const ROLE_IDS: RoleId[] = ["spec.writer", "spec.reviewers", "code.builder", "code.reviewers", "chat", "fast", "background"];
export const isRole = (r: unknown): r is RoleId => ROLE_IDS.includes(r as RoleId);

export interface RolePolicy {
  onUsageLimit: "failover" | "wait";
  /** "wait" only waits this long; a later reset fails over anyway. */
  maxWaitMin: number;
}
export const DEFAULT_POLICY: RolePolicy = { onUsageLimit: "failover", maxWaitMin: 60 };

/** How long a link stays skipped after a usage limit that didn't say when it resets. */
export const DEFAULT_COOLDOWN_MS = 60 * 60_000;

/** What resolveRole needs to know about a link's connection. */
export interface LinkState {
  disabled: boolean;
  auth: AuthState;
  /** Its host can take work now (a runner connection: a runner is online). */
  online: boolean;
}

export interface Cooldown {
  connectionId: string;
  /** Only this model (a per-model limit); unset: the whole connection. */
  model?: string;
  until: number;
  reason?: string;
}

export type SkipReason = "missing" | "disabled" | "signed_out" | "offline" | "cooldown";

export interface LinkView {
  index: number;
  link: ModelSelection;
  skip: SkipReason | null;
  /** cooldown: when the link is usable again. */
  until?: number;
}

export interface RoleContext {
  /** The connection's state, or null when it no longer exists. */
  state(connectionId: string): LinkState | null;
  cooldowns: Cooldown[];
  now: number;
}

/** Every link of a chain and why it's skipped, if it is: the "why" behind a failover notice. */
export function explainChain(chain: ModelSelection[], ctx: RoleContext): LinkView[] {
  return chain.map((link, index) => {
    const s = ctx.state(link.connectionId);
    if (!s) return { index, link, skip: "missing" };
    if (s.disabled) return { index, link, skip: "disabled" };
    // "unknown" is allowed: we never guess "signed out" either.
    if (s.auth === "unauthenticated") return { index, link, skip: "signed_out" };
    if (!s.online) return { index, link, skip: "offline" };
    const cd = ctx.cooldowns.filter((c) => c.connectionId === link.connectionId && (!c.model || c.model === link.model) && c.until > ctx.now);
    if (cd.length) return { index, link, skip: "cooldown", until: Math.max(...cd.map((c) => c.until)) };
    return { index, link, skip: null };
  });
}

/** The usable links of a chain, in order. */
export function* resolveRole(chain: ModelSelection[], ctx: RoleContext): Generator<{ index: number; link: ModelSelection }> {
  for (const v of explainChain(chain, ctx)) if (!v.skip) yield { index: v.index, link: v.link };
}

export type FailureDecision =
  /** Try the next usable link, with a handoff; `cooldown` is recorded first. */
  | { action: "failover"; cooldown: Cooldown | null }
  /** Retry the same link at `until` (an alarm), by policy. */
  | { action: "wait"; until: number; cooldown: Cooldown }
  /** Retry the same link now (a dropped connection, an overloaded provider). */
  | { action: "retry" }
  /** Nothing another link would fix (a bad request, a refused permission). */
  | { action: "fail" };

/** What a run does when a link fails. */
export function onFailure(link: ModelSelection, failure: RunFailure, policy: RolePolicy, now: number): FailureDecision {
  switch (failure.reason) {
    case "usage_limit": {
      const until = failure.resetAt && failure.resetAt > now ? failure.resetAt : now + DEFAULT_COOLDOWN_MS;
      const cooldown: Cooldown = { connectionId: link.connectionId, until, reason: "usage_limit" };
      if (policy.onUsageLimit === "wait" && failure.resetAt && failure.resetAt - now <= policy.maxWaitMin * 60_000) return { action: "wait", until: failure.resetAt, cooldown };
      return { action: "failover", cooldown };
    }
    case "unauthenticated":
    case "not_installed":
      return { action: "failover", cooldown: null };
    case "transport_error":
    case "provider_error":
      return { action: "retry" };
    default:
      return { action: "fail" };
  }
}

/**
 * One run over a role's chain: `next()` gives the link to use, `fail()` records what happened and
 * says what to do. Links in cooldown, and links that already failed in this run, are skipped.
 */
export class RoleRun {
  private tried = new Set<number>();
  private cooldowns: Cooldown[];
  /** Failovers so far, for the task timeline ("Claude Max hit its limit… continued on OpenRouter"). */
  readonly failovers: { from: ModelSelection; to: ModelSelection | null; failure: RunFailure }[] = [];
  private current: { index: number; link: ModelSelection } | null = null;

  constructor(
    private chain: ModelSelection[],
    private policy: RolePolicy,
    private ctx: Omit<RoleContext, "now"> & { now: () => number },
  ) {
    this.cooldowns = [...ctx.cooldowns];
  }

  /** The first usable link not yet failed in this run. */
  private peek(): { index: number; link: ModelSelection } | null {
    const ctx: RoleContext = { state: this.ctx.state, cooldowns: this.cooldowns, now: this.ctx.now() };
    for (const l of resolveRole(this.chain, ctx)) if (!this.tried.has(l.index)) return l;
    return null;
  }

  /** The link to run on, or null when the chain is exhausted. */
  next(): ModelSelection | null {
    this.current = this.peek();
    return this.current?.link ?? null;
  }

  /** Records a failure on the current link and decides what to do. */
  fail(failure: RunFailure): FailureDecision {
    if (!this.current) return { action: "fail" };
    const d = onFailure(this.current.link, failure, this.policy, this.ctx.now());
    if ((d.action === "failover" || d.action === "wait") && d.cooldown) this.cooldowns.push(d.cooldown);
    if (d.action === "failover") {
      this.tried.add(this.current.index);
      this.failovers.push({ from: this.current.link, to: this.peek()?.link ?? null, failure });
    }
    return d;
  }

  /** Cooldowns recorded in this run (the caller persists them, so other runs skip the link too). */
  newCooldowns(): Cooldown[] {
    return this.cooldowns.slice(this.ctx.cooldowns.length);
  }
}

// ---------------------------------------------------------------- defaults

export interface ConnectionSummary {
  id: string;
  family: "api" | "agent";
  driver: string;
  /** The model to use when a role names none (from the catalog or the driver's defaults). */
  defaultModel: string | null;
  fastModel?: string | null;
}

/**
 * A role's chain when nobody configured one: coding prefers the user's own agents (their plans),
 * everything else prefers api connections. Connections without a default model are left out.
 */
export function defaultChain(role: RoleId, conns: ConnectionSummary[]): ModelSelection[] {
  const agentsFirst = role === "code.builder" || role === "spec.writer";
  const ordered = [...conns].sort((a, b) => (a.family === b.family ? 0 : (a.family === "agent") === agentsFirst ? -1 : 1));
  return ordered
    .filter((c) => (role === "chat" || role === "fast" || role === "background" ? c.family === "api" : true))
    .map((c) => ({ connectionId: c.id, model: (role === "fast" || role === "background" ? c.fastModel : null) ?? c.defaultModel ?? "" }))
    .filter((l) => l.model);
}
