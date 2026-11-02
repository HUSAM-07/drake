// The facts behind a bot's "Your setup" (packages/core setup/facts.ts): what serves its turns, the
// account's model connections and the machines connected to shipwith. Pure over rows the bot
// already loads, so it's unit-tested without a database.
import { DRIVER_LABELS, isSubscriptionProvider, joinDriverId, PROVIDERS, defaultRuntime, type BotConfig, type ConnectionStatus, type RunnerInfo, type SetupFacts } from "@shipwith/core";
import { FLAVORS, isFlavor } from "@shipwith/core";
import type { ConnectionRow } from "./connections/store";

const runtime = defaultRuntime();

const parse = <T,>(s: string | null, fallback: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
};

const runnerName = (host: string, runners: RunnerInfo[]) => (host.startsWith("runner:") ? (runners.find((r) => r.id === host.slice(7))?.name ?? "a machine that's been removed") : null);

function connectionKind(r: ConnectionRow): string {
  const family = runtime.family(joinDriverId(r.driver, r.flavor));
  if (family === "agent") return "agent CLI on the user's plan";
  if (isFlavor(r.flavor) && FLAVORS[r.flavor].local) return "local model server";
  return "API key";
}

function connectionState(r: ConnectionRow, runners: RunnerInfo[]): string {
  if (r.disabled) return "turned off";
  const s = parse<ConnectionStatus | null>(r.status, null);
  const machine = runnerName(r.host, runners);
  const onRunner = r.host.startsWith("runner:") || runtime.family(joinDriverId(r.driver, r.flavor)) === "agent";
  if (onRunner && !runners.some((x) => x.connected && (machine === null || r.host === `runner:${x.id}`))) return "its machine is offline";
  if (s?.installed === false) return "not installed";
  if (s?.auth === "unauthenticated") return "signed out";
  if (s?.error) return `failing: ${s.error.message.slice(0, 80)}`;
  if (s?.usage?.windows?.some((w) => w.usedPercent >= 100)) return "at its usage limit";
  return "ready";
}

type RunnerAgentLite = Pick<NonNullable<RunnerInfo["agents"]>[number], "id" | "installed" | "version" | "auth" | "account">;

export interface SelfInputs {
  bot: BotConfig;
  /** The conversation model the bot's turns use (its own, or the provider's default). */
  model: string | null;
  /** Plan bots: the API provider and model for background work, if one is connected. */
  background: { provider: string; model: string } | null;
  /** The runner that answered this bot's last chat turn, if any. */
  chatRunnerId: string | null;
}

export function setupFacts(self: SelfInputs, rows: ConnectionRow[], runners: RunnerInfo[]): SetupFacts {
  const { bot } = self;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const online = runners.filter((r) => r.connected);
  let via: string;
  let runsOn: string;
  let background: string | null = null;
  if (isSubscriptionProvider(bot.provider)) {
    via = "Claude Code, signed in with the user's own Claude plan";
    const chat = online.find((r) => r.id === self.chatRunnerId) ?? online.find((r) => r.chat);
    runsOn = chat ? `${chat.name}, the user's machine` : "the user's machine (none is online right now, so chat turns can't run)";
    background = self.background ? `${self.background.model} via ${PROVIDERS[self.background.provider as keyof typeof PROVIDERS]?.label ?? self.background.provider}` : "no API model (background work can't run until one is connected)";
  } else if (bot.modelSelection && byId.has(bot.modelSelection.connectionId)) {
    const c = byId.get(bot.modelSelection.connectionId)!;
    via = `the user's "${c.label}" connection (${connectionKind(c)})`;
    runsOn = runnerName(c.host, runners) ?? "shipwith's servers";
  } else if (bot.modelSelection) {
    via = "a connection that's been removed";
    runsOn = "nothing (pick another model in the model menu)";
  } else {
    via = PROVIDERS[(bot.provider ?? "openrouter") as keyof typeof PROVIDERS]?.label ?? String(bot.provider);
    runsOn = "shipwith's servers";
  }
  return {
    self: { model: self.model, via, runsOn, background },
    connections: rows.map((r) => ({ label: r.label, kind: connectionKind(r), state: connectionState(r, runners), machine: runnerName(r.host, runners) })),
    machines: runners.map((r) => ({
      name: r.name,
      online: r.connected,
      lastSeen: r.lastSeen,
      agents: ((r.agents as RunnerAgentLite[] | undefined) ?? r.drivers.map((d) => ({ id: d.id, installed: d.status.installed, version: d.status.version, auth: d.status.signedIn === true ? ("authenticated" as const) : d.status.signedIn === false ? ("unauthenticated" as const) : ("unknown" as const), account: d.status.account ? { email: d.status.account } : null }) as RunnerAgentLite))
        .filter((a) => a.id in DRIVER_LABELS && a.id !== "shipwith")
        .map((a) => ({ id: a.id, label: DRIVER_LABELS[a.id as keyof typeof DRIVER_LABELS], installed: a.installed, version: a.version, auth: a.auth, account: a.account?.email ?? a.account?.plan ?? null })),
    })),
  };
}
