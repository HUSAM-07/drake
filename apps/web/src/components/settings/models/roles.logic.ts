// The roles editor (03-connect-ux.md §5): what each role is for and how it's filled by default,
// editing a chain (add a fallback, move, remove, change a link's model or effort), and how a
// link that can't be used now says why.
import type { LinkView, Model, ModelSelection, RoleId, RolePolicy } from "@shipwith/core";
import { shortTime } from "../../../lib/connections.logic";

export interface RoleMeta {
  id: RoleId;
  label: string;
  /** How it's filled when nobody edited it (the "Defaults" resolution). */
  defaults: string;
}

export const ROLES: RoleMeta[] = [
  { id: "spec.writer", label: "Spec writer", defaults: "Your best frontier model on an agent connection, since it reads the repo." },
  { id: "spec.reviewers", label: "Spec reviewers", defaults: "One or two strong models from vendors other than the writer's." },
  { id: "code.builder", label: "Builder", defaults: "The spec writer's connection, on a strong model or better." },
  { id: "code.reviewers", label: "Code reviewers", defaults: "Like spec reviewers: other vendors catch what one misses." },
  { id: "chat", label: "Chat", defaults: "Your agents' replies when they don't pick a model themselves." },
  { id: "fast", label: "PR writer and review guide", defaults: "A fast model." },
  { id: "background", label: "Background", defaults: "Heartbeats and routines: the cheapest fast API model." },
];

export const roleLabel = (id: RoleId) => ROLES.find((r) => r.id === id)?.label ?? id;

export function moveLink(chain: ModelSelection[], from: number, to: number): ModelSelection[] {
  if (from === to || from < 0 || from >= chain.length) return chain;
  const next = [...chain];
  const [l] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, l);
  return next;
}

export const removeLink = (chain: ModelSelection[], i: number) => chain.filter((_, j) => j !== i);

export function replaceLink(chain: ModelSelection[], i: number, link: ModelSelection): ModelSelection[] {
  return chain.map((l, j) => (j === i ? link : l));
}

/** Adds a link at the end, unless the same connection and model is already in the chain. */
export function addLink(chain: ModelSelection[], link: ModelSelection): ModelSelection[] {
  return chain.some((l) => l.connectionId === link.connectionId && l.model === link.model) ? chain : [...chain, link];
}

/** Why a link is skipped now, in a few words. */
export function skipLabel(v: Pick<LinkView, "skip" | "until"> | undefined, now: number): string | null {
  switch (v?.skip) {
    case "missing":
      return "Removed";
    case "disabled":
      return "Off";
    case "signed_out":
      return "Signed out";
    case "offline":
      return "Offline";
    case "cooldown":
      return v.until ? `Limited until ${shortTime(v.until, now)}` : "Limited";
    default:
      return null;
  }
}

/** "Fail over" / "Wait up to 60 min", the sentence under a chain. */
export function policyText(p: RolePolicy): string {
  return p.onUsageLimit === "failover" ? "Fail over to the next link" : `Wait up to ${p.maxWaitMin} min, then fail over`;
}

/** Saving a chain pins the role (it stops following the defaults); equal chains need no save. */
export function sameChain(a: ModelSelection[], b: ModelSelection[]): boolean {
  return a.length === b.length && a.every((l, i) => l.connectionId === b[i].connectionId && l.model === b[i].model && JSON.stringify(l.options ?? []) === JSON.stringify(b[i].options ?? []));
}

/** The tier a role asks for first (03 §5's default resolution). */
const WANTS: Record<RoleId, Model["tier"][]> = {
  "spec.writer": ["frontier", "strong", "fast"],
  "spec.reviewers": ["frontier", "strong", "fast"],
  "code.builder": ["strong", "frontier", "fast"],
  "code.reviewers": ["frontier", "strong", "fast"],
  chat: ["strong", "frontier", "fast"],
  fast: ["fast", "strong", "frontier"],
  background: ["fast", "strong", "frontier"],
};

/** The model a role takes from a connection ("Use it for…"): the first of the tier it wants, among current models. */
export function modelForRole(role: RoleId, models: Model[]): string | null {
  const usable = models.filter((m) => m.status !== "update_required" && m.status !== "legacy");
  for (const tier of WANTS[role]) {
    const m = usable.find((x) => x.tier === tier);
    if (m) return m.id;
  }
  return usable[0]?.id ?? models[0]?.id ?? null;
}

/** "Use it for" this role: the connection leads the chain (its other links stay as fallbacks), or leaves it. */
export function chainUsing(chain: ModelSelection[], connectionId: string, model: string | null, on: boolean): ModelSelection[] {
  const rest = chain.filter((l) => l.connectionId !== connectionId);
  return on && model ? [{ connectionId, model }, ...rest] : rest;
}
