// What an agent knows about its own setup: the model it runs on and through what, the account's
// model connections, and the machines that run its work with their agent CLIs. The server gathers
// these facts; this file writes them for the system prompt (short) and for setup_status (detailed).
import type { AuthState } from "../runtime/types";
import { SETUP_RECIPES } from "./recipes";

export interface SetupFacts {
  /** This bot: the model for its chat turns and what serves it. */
  self: {
    model: string | null;
    /** "Claude Code (your Claude plan)", "OpenRouter", a connection's label. */
    via: string;
    /** Where those turns run: "shipwith's servers", or a machine's name. */
    runsOn: string;
    /** A plan bot's model for background work (routines, heartbeats), when it differs. */
    background?: string | null;
  };
  connections: {
    label: string;
    /** "API key", "agent CLI", "local model server". */
    kind: string;
    /** "ready", "signed out", "turned off", "machine offline", "not installed"… */
    state: string;
    /** Where it runs, for agent CLIs and local servers. */
    machine?: string | null;
  }[];
  machines: {
    name: string;
    online: boolean;
    /** The Mac app (true), or the runner CLI. */
    app?: boolean;
    lastSeen?: number;
    agents: { id: string; label: string; installed: boolean; version: string | null; auth: AuthState; account?: string | null }[];
  }[];
}

const authWord = (a: AuthState) => (a === "authenticated" ? "signed in" : a === "unauthenticated" ? "signed out" : "sign-in unknown");

/** One machine as a phrase: "Husam's MacBook (online): Claude Code signed in, Codex signed out". */
function machinePhrase(m: SetupFacts["machines"][number]): string {
  const installed = m.agents.filter((a) => a.installed);
  const agents = installed.length ? installed.map((a) => `${a.label} ${authWord(a.auth)}`).join(", ") : "no agent CLIs installed";
  return `${m.name} (${m.online ? "online" : "offline"}): ${agents}`;
}

/** The system prompt's "Your setup" section: a few lines, so it stays cheap on every turn. */
export function setupPromptLines(f: SetupFacts): string[] {
  const lines = [`- You: ${f.self.model ? `${f.self.model} via ` : ""}${f.self.via}, running on ${f.self.runsOn}.${f.self.background ? ` Background work (routines, heartbeats, webhooks) uses ${f.self.background}.` : ""}`];
  if (f.connections.length) lines.push(`- Model connections: ${f.connections.map((c) => `${c.label} (${c.kind}, ${c.state})`).join("; ")}.`);
  else lines.push("- Model connections: none yet (shipwith's shared models only).");
  if (f.machines.length) lines.push(`- Machines that run agent CLIs for the user: ${f.machines.map(machinePhrase).join("; ")}.`);
  else lines.push("- Machines: none. The user hasn't connected a computer to run agent CLIs (Claude Code, Codex…) on their own plans.");
  lines.push(
    `- The <wake> surface says where the user is writing from: web (the shipwith site or Mac app), telegram, slack or cli.`,
    `- When the user asks what you run on, why something isn't available, or how to set something up: load setup_status for details and the shipwith-setup skill for advice. Offer a setup step with suggest_setup; you never install anything yourself.`,
  );
  return lines;
}

const ago = (ms: number, now: number) => {
  const m = Math.round((now - ms) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

/** setup_status's answer: everything above, in detail, with what's missing and how it'd be set up. */
export function setupReport(f: SetupFacts, now = Date.now()): string {
  const out: string[] = ["# Your setup", "", "## You", `- Model: ${f.self.model ?? "the connection's default"}`, `- Through: ${f.self.via}`, `- Runs on: ${f.self.runsOn}`];
  if (f.self.background) out.push(`- Background work: ${f.self.background}`);
  out.push("", "## Model connections");
  if (!f.connections.length) out.push("- None. Add one in Settings → Models: an API key (OpenRouter, Anthropic, OpenAI…) or an agent CLI signed in with the user's own plan.");
  for (const c of f.connections) out.push(`- ${c.label}: ${c.kind}, ${c.state}${c.machine ? `, on ${c.machine}` : ""}`);
  out.push("", "## Machines");
  if (!f.machines.length) out.push("- None. The Mac app (shipwith.si/download/mac) or `npx shipwith@latest runner` makes a computer run agent CLIs for the user.");
  for (const m of f.machines) {
    out.push(`- ${m.name}: ${m.online ? "online" : `offline${m.lastSeen != null ? `, last seen ${ago(m.lastSeen, now)}` : ""}`}${m.app ? " (Mac app)" : ""}`);
    if (!m.agents.length) {
      out.push("  - It hasn't reported its agent CLIs yet.");
      continue;
    }
    const known = new Map(m.agents.map((a) => [a.id, a]));
    for (const r of SETUP_RECIPES) {
      const a = known.get(r.id);
      if (a?.installed) out.push(`  - ${r.label} ${a.version ?? ""}: ${authWord(a.auth)}${a.account ? ` as ${a.account}` : ""}`.replace(/ +:/, ":"));
      else out.push(`  - ${r.label}: not installed (suggest_setup step "${r.id}")`);
    }
  }
  return out.join("\n");
}
