// What the UI says about a connection: where it runs, its one-line status (adapted from T3 Code's
// providerStatus.ts, docs/plans/next-phase/03-connect-ux.md §2), its usage bars, and the few
// derived facts other views need (which old provider name a bot stores, which sessions it can
// continue). Pure: the caller passes the runners and the clock.
import { FLAVORS, isFlavor, legacyProviderFor, type BotSummary, type ConnectionStatus, type ModelSelection, type ProviderId, type UsageWindow } from "@shipwith/core";
import type { ConnectionView } from "./api";

/** The runner fields this needs (RunnerInfo from @shipwith/core has them). */
export interface RunnerLite {
  id: string;
  name: string;
  connected: boolean;
}

export interface StatusContext {
  runners: RunnerLite[];
  now: number;
  /** The runner inside this Mac app, when there is one: its name reads "This Mac". */
  thisRunnerId?: string | null;
  /** The next link a role fails over to from this connection ("OpenRouter · Sonnet"). */
  failoverTo?: string | null;
}

export type StatusKind = "checking" | "offline" | "off" | "not_installed" | "signed_out" | "key_rejected" | "limited" | "advisory" | "unreachable" | "unknown_auth" | "unsupported" | "ok";

/** quiet: healthy, no dot. pending: waiting for a report. warn/error: a dot, and the row says why. */
export type StatusTone = "quiet" | "pending" | "warn" | "error";

export type StatusAction =
  | { kind: "copy"; label: string; command: string }
  | { kind: "install"; label: string; command: string }
  | { kind: "update"; label: string; command: string }
  | { kind: "sign_in" | "replace_key" | "turn_on" | "view_roles" | "check"; label: string };

export interface StatusView {
  kind: StatusKind;
  tone: StatusTone;
  headline: string;
  detail: string;
  action: StatusAction | null;
}

export const RUNNER_COMMAND = "npx shipwith@latest runner";

const LOCAL = (c: Pick<ConnectionView, "flavor">) => isFlavor(c.flavor) && !!FLAVORS[c.flavor].local;

/** Its work runs on the user's machine (an agent CLI, or a local model server). */
export const runsOnRunner = (c: Pick<ConnectionView, "family" | "flavor" | "host">) => c.family === "agent" || LOCAL(c) || c.host.startsWith("runner:");

/** The CLI an agent connection drives, as the user would type it. */
export function cliName(driverId: string): string | null {
  const known: Record<string, string> = { "claude-code": "claude", codex: "codex", cursor: "cursor-agent", opencode: "opencode", "acp:gemini": "gemini", "acp:grok": "grok", "acp:goose": "goose", "acp:qwen": "qwen" };
  return known[driverId] ?? null;
}

const INSTALL: Record<string, string> = {
  "claude-code": "npm install -g @anthropic-ai/claude-code",
  codex: "npm install -g @openai/codex",
  "acp:gemini": "npm install -g @google/gemini-cli",
  opencode: "npm install -g opencode-ai",
};

/** Whose account it is, for copy ("Sign in to your Anthropic account"). */
export function vendorLabel(c: Pick<ConnectionView, "driver" | "flavor" | "driverId">): string {
  if (c.driver === "claude-code") return "Claude";
  if (c.driver === "codex") return "ChatGPT";
  if (c.driver === "cursor") return "Cursor";
  if (c.driver === "opencode") return "OpenCode";
  if (c.driver === "anthropic") return "Anthropic";
  if (c.driver === "openrouter") return "OpenRouter";
  if (c.driverId === "acp:gemini") return "Google";
  if (c.driverId === "acp:grok") return "xAI";
  if (isFlavor(c.flavor)) return FLAVORS[c.flavor].label;
  return "the provider";
}

/** The places an agent (or local model server) connection can be moved to, for "Where it runs". */
export function hostChoices(c: Pick<ConnectionView, "hosts" | "host">, runners: RunnerLite[], thisRunnerId?: string | null): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  if (c.hosts.includes("runner")) {
    out.push({ value: "runner:*", label: "Any of my machines" });
    for (const r of runners) out.push({ value: `runner:${r.id}`, label: r.id === thisRunnerId ? "This Mac" : r.name });
    // A pinned runner that's been removed still shows, so the picker reads true.
    if (c.host.startsWith("runner:") && c.host !== "runner:*" && !runners.some((r) => `runner:${r.id}` === c.host)) out.push({ value: c.host, label: "A removed runner" });
  }
  if (c.hosts.includes("computer")) out.push({ value: "computer", label: "Cloud computer" });
  return out;
}

/** The roles a 409 `in_use` names, as "Spec writer" or "Builder (a project)". */
export function inUseRoles(data: Record<string, unknown>, label: (role: string) => string): string[] {
  const roles = Array.isArray(data.roles) ? (data.roles as { role?: unknown; projectId?: unknown }[]) : [];
  const seen = new Set<string>();
  for (const r of roles) if (typeof r?.role === "string") seen.add(r.projectId ? `${label(r.role)} (a project)` : label(r.role));
  return [...seen];
}

/** Whether a runner can take this connection's work now. Hosts that aren't runners are always up. */
export function hostOnline(host: string, runners: RunnerLite[]): boolean {
  if (host === "runner:*") return runners.some((r) => r.connected);
  if (host.startsWith("runner:")) return runners.some((r) => r.id === host.slice(7) && r.connected);
  return true;
}

/** Where it runs, as the muted chip under the label says it. */
export function hostLabel(c: Pick<ConnectionView, "host" | "family" | "flavor">, runners: RunnerLite[], thisRunnerId?: string | null): string {
  const h = c.host;
  if (h.startsWith("runner:") && h !== "runner:*") {
    const id = h.slice(7);
    if (id === thisRunnerId) return "This Mac";
    const r = runners.find((x) => x.id === id);
    return r ? `${r.name} (runner)` : "A removed runner";
  }
  if (h === "runner:*" || runsOnRunner(c)) {
    // One runner: name it. Several: any of them takes the work.
    if (runners.length === 1) return runners[0].id === thisRunnerId ? "This Mac" : `${runners[0].name} (runner)`;
    return "Any of my machines";
  }
  if (h === "computer") return "Cloud computer";
  return "shipwith servers";
}

/** The host's name in a sentence ("MacBook Pro", "your machine"). */
function hostName(c: ConnectionView, ctx: StatusContext): string {
  if (c.host.startsWith("runner:") && c.host !== "runner:*") {
    const id = c.host.slice(7);
    if (id === ctx.thisRunnerId) return "this Mac";
    return ctx.runners.find((r) => r.id === id)?.name ?? "your machine";
  }
  if (ctx.runners.length === 1) return ctx.runners[0].id === ctx.thisRunnerId ? "this Mac" : ctx.runners[0].name;
  return "your machine";
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "a•••@gmail.com": enough to tell two accounts apart, not enough to read out. */
export function redactEmail(email: string | null | undefined): string {
  if (!email) return "";
  const at = email.indexOf("@");
  if (at < 1) return "•••";
  return `${email[0]}•••${email.slice(at)}`;
}

/** "3:40 pm" today, "Tue 3:40 pm" within a week, else a date. */
export function shortTime(at: number, now: number): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (new Date(now).toDateString() === d.toDateString()) return time;
  if (at - now < 6 * 86_400_000) return `${d.toLocaleDateString(undefined, { weekday: "short" })} ${time}`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Windows at their limit, the latest reset first. */
export function limitedWindows(status: ConnectionStatus | null | undefined): UsageWindow[] {
  return (status?.usage?.windows ?? []).filter((w) => w.usedPercent >= 100).sort((a, b) => (b.resetsAt ?? 0) - (a.resetsAt ?? 0));
}

export interface UsageBar {
  id: string;
  label: string;
  percent: number;
  /** ≥ 90%: the bar turns to the attention colour. */
  hot: boolean;
  resetsAt?: number;
}

export function usageBars(status: ConnectionStatus | null | undefined): UsageBar[] {
  return (status?.usage?.windows ?? []).map((w) => ({ id: w.id, label: w.label, percent: Math.max(0, Math.min(100, Math.round(w.usedPercent))), hot: w.usedPercent >= 90, ...(w.resetsAt ? { resetsAt: w.resetsAt } : {}) }));
}

/**
 * The connection's one-line status. Order matters: the first condition that holds wins, so a
 * connection that's switched off says "Off" rather than complaining about its offline host.
 */
export function statusView(c: ConnectionView, ctx: StatusContext): StatusView {
  const s = c.status;
  const agent = c.family === "agent";
  const vendor = vendorLabel(c);
  const where = hostName(c, ctx);
  if (!c.supported) return { kind: "unsupported", tone: "warn", headline: "Not supported yet", detail: "Your runner reported this, but this version of shipwith can't use it yet.", action: null };
  if (c.disabled) return { kind: "off", tone: "quiet", headline: "Off", detail: "Not used for new work.", action: { kind: "turn_on", label: "Turn on" } };
  if (runsOnRunner(c) && !ctx.runners.length) {
    return { kind: "offline", tone: "warn", headline: "No machine connected", detail: "Run shipwith on your Mac, or open the Mac app.", action: { kind: "copy", label: "Copy command", command: RUNNER_COMMAND } };
  }
  if (runsOnRunner(c) && !hostOnline(c.host, ctx.runners)) {
    return { kind: "offline", tone: "warn", headline: `${cap(where)} is offline`, detail: `Start shipwith on ${where}, or open the Mac app.`, action: { kind: "copy", label: "Copy command", command: RUNNER_COMMAND } };
  }
  if (!s) return { kind: "checking", tone: "pending", headline: "Checking…", detail: `Waiting for ${where} to report.`, action: null };
  if (agent && s.installed === false) {
    const cli = cliName(c.driverId) ?? c.driver;
    const cmd = INSTALL[c.driverId];
    return { kind: "not_installed", tone: "error", headline: "Not installed", detail: `\`${cli}\` isn't on ${where}'s PATH.`, action: cmd ? { kind: "install", label: "Install", command: cmd } : null };
  }
  if (agent && s.auth === "unauthenticated") return { kind: "signed_out", tone: "error", headline: "Signed out", detail: `Sign in to your ${vendor} account.`, action: { kind: "sign_in", label: "Sign in" } };
  // Signed out on purpose: the key is gone, not refused.
  if (!agent && s.auth === "unauthenticated" && !c.public.last4) return { kind: "signed_out", tone: "error", headline: "Signed out", detail: `Add your ${vendor} key to use it again.`, action: { kind: "replace_key", label: "Add key" } };
  if (!agent && (s.auth === "unauthenticated" || s.error?.reason === "unauthenticated")) {
    return { kind: "key_rejected", tone: "error", headline: "Key rejected", detail: `${vendor} said: ${s.error?.message ?? "the key isn't valid."}`, action: { kind: "replace_key", label: "Replace key" } };
  }
  const limited = limitedWindows(s);
  if (limited.length) {
    const w = limited[0];
    return {
      kind: "limited",
      tone: "warn",
      headline: w.resetsAt ? `Limited until ${shortTime(w.resetsAt, ctx.now)}` : "Limited",
      detail: `${w.label} at 100%. Roles fail over to ${ctx.failoverTo ?? "the next link"}.`,
      action: { kind: "view_roles", label: "View roles" },
    };
  }
  if (s.advisory) {
    const a = s.advisory;
    const headline = a.kind === "update" ? "Update recommended" : a.kind === "unsupported" ? "Update required" : a.kind === "limited" ? "Limited" : "Needs attention";
    return { kind: "advisory", tone: a.kind === "update" ? "warn" : "error", headline, detail: a.message, action: a.command ? { kind: "update", label: "Update", command: a.command } : null };
  }
  if (s.error) return { kind: "unreachable", tone: "warn", headline: "Couldn't check", detail: s.error.message, action: { kind: "check", label: "Check again" } };
  if (agent && s.auth === "unknown") return { kind: "unknown_auth", tone: "warn", headline: "Not checked yet", detail: `${cap(where)} hasn't said whether you're signed in.`, action: { kind: "sign_in", label: "Sign in" } };
  if (agent) {
    const plan = s.account?.plan ? ` · ${s.account.plan}` : "";
    return { kind: "ok", tone: "quiet", headline: `Signed in${plan}`, detail: redactEmail(s.account?.email) || (s.version ? `${cliName(c.driverId) ?? c.driver} ${s.version}` : ""), action: null };
  }
  const models = s.models != null ? `${s.models} model${s.models === 1 ? "" : "s"}` : "";
  const key = c.public.last4 ? `key ending ${c.public.last4}` : c.public.host ?? "";
  return { kind: "ok", tone: "quiet", headline: "Connected", detail: [models, key].filter(Boolean).join(" · "), action: null };
}

/** Ready for new work: on, signed in (or never asked), and its host is up. */
export const isReady = (v: StatusView) => v.kind === "ok" || v.kind === "unknown_auth" || (v.kind === "advisory" && v.tone === "warn");

/** Which status a recovery banner was dismissed for: a new failure shows again. */
export const statusKey = (c: Pick<ConnectionView, "id">, v: StatusView) => `${c.id}:${v.kind}:${v.headline}`;

/** Recovery is worth a banner for these (a chat or task can't run until they're fixed). */
export const needsRecovery = (v: StatusView) => v.kind === "signed_out" || v.kind === "key_rejected" || v.kind === "limited" || v.kind === "offline" || v.kind === "not_installed";

/**
 * Which sessions a connection can continue. API connections all run in shipwith's own harness,
 * which keeps the history, so any of them can pick up; an agent's session lives in its CLI, so
 * only the same connection can resume it.
 */
export const continuationKey = (c: Pick<ConnectionView, "id" | "family">) => (c.family === "api" ? "harness" : `agent:${c.id}`);

/**
 * An account still on the server's shared OpenRouter key has no connection for it. The picker shows
 * it as one anyway, so a bot on it can be seen and picked, under this id.
 */
export const SHARED_OPENROUTER = "shared:openrouter";

/** The provider name a bot stores today (bots move to a ModelSelection later), or null when a bot can't use it yet. */
export function botProviderOf(c: Pick<ConnectionView, "driver" | "flavor" | "family">): ProviderId | null {
  if (c.driver === "claude-code") return "claude-code";
  if (c.family !== "api") return null;
  return legacyProviderFor(c.driver, c.flavor);
}

/** A connection chat can run on: an api one, or Claude Code on the user's plan. */
export const chatCapable = (c: Pick<ConnectionView, "id" | "driver" | "family">) => c.id === SHARED_OPENROUTER || c.family === "api" || c.driver === "claude-code";

/**
 * What the bot's picker shows: its selection when it has one (a connection that's gone shows
 * nothing), else the connection its provider name means: the one migrated from its old key first,
 * else the first that fits.
 */
export function botSelection(bot: Pick<BotSummary, "provider" | "model" | "modelSelection">, conns: Pick<ConnectionView, "id" | "driver" | "flavor" | "family" | "public">[]): ModelSelection[] {
  if (bot.modelSelection) return conns.some((c) => c.id === bot.modelSelection!.connectionId) ? [bot.modelSelection] : [];
  const provider = bot.provider ?? "openrouter";
  const legacy = provider === "openrouter" ? "openrouter" : `llm:${provider}`;
  const matching = conns.filter((c) => (c.id === SHARED_OPENROUTER ? provider === "openrouter" : botProviderOf(c) === provider));
  const conn = matching.find((c) => c.public.legacyKind === legacy) ?? matching[0];
  return conn && bot.model ? [{ connectionId: conn.id, model: bot.model }] : [];
}

// ---------------------------------------------------------------- colours and marks

/** A connection's colour is an accent token name; these are the ones offered. */
export const CONNECTION_COLORS = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5", "chart-6", "chart-7"] as const;
export type ConnectionColor = (typeof CONNECTION_COLORS)[number];

/** Token classes per colour (written out so Tailwind sees them). */
export const COLOR_CLASS: Record<ConnectionColor, { dot: string; text: string; tint: string }> = {
  "chart-1": { dot: "bg-chart-1", text: "text-chart-1", tint: "bg-chart-1/15" },
  "chart-2": { dot: "bg-chart-2", text: "text-chart-2", tint: "bg-chart-2/15" },
  "chart-3": { dot: "bg-chart-3", text: "text-chart-3", tint: "bg-chart-3/15" },
  "chart-4": { dot: "bg-chart-4", text: "text-chart-4", tint: "bg-chart-4/15" },
  "chart-5": { dot: "bg-chart-5", text: "text-chart-5", tint: "bg-chart-5/15" },
  "chart-6": { dot: "bg-chart-6", text: "text-chart-6", tint: "bg-chart-6/15" },
  "chart-7": { dot: "bg-chart-7", text: "text-chart-7", tint: "bg-chart-7/15" },
};

export const colorClass = (color: string | null | undefined) => (color && color in COLOR_CLASS ? COLOR_CLASS[color as ConnectionColor] : null);

/** The brand logo for a driver id, when there's one (IntegrationLogo names). */
export function markOf(driverId: string): "anthropic" | "claude" | "openai" | "openrouter" | "xai" | "gemini" | null {
  switch (driverId) {
    case "anthropic":
      return "anthropic";
    case "claude-code":
      return "claude";
    case "codex":
    case "openai-compatible:openai":
      return "openai";
    case "openrouter":
      return "openrouter";
    case "openai-compatible:xai":
    case "acp:grok":
      return "xai";
    case "openai-compatible:google":
    case "acp:gemini":
      return "gemini";
    default:
      return null;
  }
}

/** The recovery banner's sentence: "Claude · work is signed out". */
export function recoveryText(c: Pick<ConnectionView, "label">, v: StatusView): string {
  switch (v.kind) {
    case "signed_out":
      return `${c.label} is signed out`;
    case "key_rejected":
      return `${c.label}'s key was rejected`;
    case "limited":
      return `${c.label} is ${v.headline.charAt(0).toLowerCase()}${v.headline.slice(1)}`;
    case "offline":
      // The headline starts with the machine's name: keep its capitals.
      return `${c.label} can't run: ${v.headline}`;
    case "not_installed":
      return `${c.label} isn't installed`;
    default:
      return `${c.label}: ${v.headline}`;
  }
}
