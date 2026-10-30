// What a runner reports about the agents and local model servers on its machine. Probes must have
// no side effects (T3 Code: "Setup must not happen as a health-check side effect"): version and
// status commands, GETs to local ports. Never a sign-in, never a turn.
import type { DriverStatus } from "../adapters/agent";
import { unknownModel } from "./catalog";
import type { AgentProbe } from "./types";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A driver's probe as protocol v4 reports it. */
export function agentProbe(id: string, s: DriverStatus): AgentProbe {
  const account = s.account ? (EMAIL.test(s.account) ? { email: s.account } : { plan: s.account }) : null;
  return { id, installed: s.installed, version: s.version, auth: s.signedIn === true ? "authenticated" : s.signedIn === false ? "unauthenticated" : "unknown", account };
}

/** The other way, for code that still reads DriverStatus (runner lists, the Claude plan's status). */
export function driverStatus(p: AgentProbe): DriverStatus {
  return { installed: p.installed, version: p.version, signedIn: p.auth === "authenticated" ? true : p.auth === "unauthenticated" ? false : null, account: p.account?.email ?? p.account?.plan ?? null };
}

/** Local model servers a runner checks: their protocol v4 id, and the read-only GET that lists models. */
export const LOCAL_MODEL_SERVERS = [
  { id: "openai-compatible:ollama", url: "http://127.0.0.1:11434/api/tags", list: (j: any): string[] => (j?.models ?? []).map((m: any) => m?.name).filter((n: unknown) => typeof n === "string") },
  { id: "openai-compatible:lmstudio", url: "http://127.0.0.1:1234/v1/models", list: (j: any): string[] => (j?.data ?? []).map((m: any) => m?.id).filter((n: unknown) => typeof n === "string") },
] as const;

/** Probes Ollama and LM Studio on this machine. A server that isn't running is "not installed". */
export async function probeLocalModelServers(f: typeof fetch = fetch, timeoutMs = 1500): Promise<AgentProbe[]> {
  return Promise.all(
    LOCAL_MODEL_SERVERS.map(async (s): Promise<AgentProbe> => {
      try {
        const res = await f(s.url, { method: "GET", signal: AbortSignal.timeout(timeoutMs) });
        if (!res.ok) return { id: s.id, installed: false, version: null, auth: "unknown" };
        const ids = s.list(await res.json()).slice(0, 100);
        // No sign-in: a local server that answers is ready.
        return { id: s.id, installed: true, version: null, auth: "authenticated", models: ids.map(unknownModel) };
      } catch {
        return { id: s.id, installed: false, version: null, auth: "unknown" };
      }
    }),
  );
}

/** Whether two probe lists differ in anything the server shows (the runner sends `status` only on change). */
export function probesDiffer(a: AgentProbe[], b: AgentProbe[]): boolean {
  const key = (ps: AgentProbe[]) => JSON.stringify([...ps].sort((x, y) => x.id.localeCompare(y.id)).map((p) => [p.id, p.installed, p.version, p.auth, p.account ?? null, p.models?.map((m) => m.id) ?? null, p.usage?.windows ?? null]));
  return key(a) !== key(b);
}
