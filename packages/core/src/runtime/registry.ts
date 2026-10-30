// One registry for both driver families. Agent drivers keep their own DriverRegistry (hosts pick
// one by id to open sessions); this wraps it with the api drivers so the server, the runner
// protocol and the contract tests see one list. Ids are `driver` or `driver:flavor`
// ("openai-compatible:groq"), and unknown ones are reported, never fatal.
import { DriverRegistry, type AgentDriver, type DriverCapabilities } from "../adapters/agent";
import { defaultDrivers } from "../adapters";
import type { ProcessHostKind } from "../adapters/process";
import type { ApiDriverId } from "./api";
import { HARNESS_CAPABILITIES } from "./capabilities";
import { FLAVORS, FLAVOR_IDS, isFlavor, type FlavorId } from "./flavors";
import { DRIVER_ID, splitDriverId } from "./ids";
import type { Capabilities, DriverFamily, HostKind } from "./types";

/** How a connection signs in (one flow component renders each, runtime/types AuthInteraction). */
export type SignInMethod = "credentials" | "browser" | "terminal" | "none";

interface DriverInfoBase {
  id: string;
  family: DriverFamily;
  label: string;
  vendor: string;
  hosts: HostKind[];
  capabilities: Capabilities;
  signIn: SignInMethod[];
}

export interface ApiDriverInfo extends DriverInfoBase {
  id: ApiDriverId;
  family: "api";
  /** openai-compatible only. */
  flavors: FlavorId[] | null;
}

export interface AgentDriverInfo extends DriverInfoBase {
  family: "agent";
  capabilities: DriverCapabilities;
  /** True when the agent signs in with the user's own plan (never through credentials we hold). */
  subscriptionLogin: boolean;
  /** The vendor's own sign-in command, run in a terminal on the user's machine (remote: device auth). */
  login?: { command: string; remote?: string };
  driver: AgentDriver;
}

export type DriverInfo = ApiDriverInfo | AgentDriverInfo;

const API_DRIVERS: ApiDriverInfo[] = [
  { id: "anthropic", family: "api", label: "Anthropic", vendor: "anthropic", hosts: ["server", "runner", "computer"], capabilities: HARNESS_CAPABILITIES, signIn: ["credentials"], flavors: null },
  { id: "openrouter", family: "api", label: "OpenRouter", vendor: "openrouter", hosts: ["server", "runner", "computer"], capabilities: HARNESS_CAPABILITIES, signIn: ["browser", "credentials"], flavors: null },
  { id: "openai-compatible", family: "api", label: "OpenAI-compatible", vendor: "other", hosts: ["server", "runner", "computer"], capabilities: HARNESS_CAPABILITIES, signIn: ["credentials"], flavors: FLAVOR_IDS },
];

const LOGINS: Record<string, AgentDriverInfo["login"]> = {
  "claude-code": { command: "claude auth login" },
  codex: { command: "codex login", remote: "codex login --device-auth" },
};

const HOST_OF: Record<ProcessHostKind, HostKind | null> = { node: "runner", container: "computer", fake: null };

function agentInfo(d: AgentDriver): AgentDriverInfo {
  return {
    id: d.id,
    family: "agent",
    label: d.label,
    vendor: d.id === "claude-code" ? "anthropic" : d.id === "codex" ? "openai" : "shipwith",
    hosts: d.capabilities.hosts.map((h) => HOST_OF[h]).filter((h): h is HostKind => !!h),
    capabilities: d.capabilities,
    subscriptionLogin: d.capabilities.subscriptionLogin,
    signIn: d.capabilities.subscriptionLogin ? ["terminal"] : ["none"],
    login: LOGINS[d.id],
    driver: d,
  };
}

export class RuntimeRegistry {
  constructor(
    readonly agents: DriverRegistry = new DriverRegistry(),
    private apis: ApiDriverInfo[] = API_DRIVERS,
  ) {}

  /** Every driver, api first. */
  list(): DriverInfo[] {
    return [...this.apis, ...this.agents.list().map(agentInfo)];
  }

  /** The driver for an id (`driver` or `driver:flavor`), or null when this build doesn't know it. */
  get(id: string): DriverInfo | null {
    if (!DRIVER_ID.test(id)) return null;
    const { driver, flavor } = splitDriverId(id);
    const api = this.apis.find((d) => d.id === driver);
    if (api) {
      if (flavor === null) return api.flavors ? null : api;
      return api.flavors && isFlavor(flavor) && api.flavors.includes(flavor) ? api : null;
    }
    if (flavor !== null) return null; // agent flavors (ACP) arrive in P7
    return this.agents.has(driver) ? agentInfo(this.agents.get(driver)) : null;
  }

  isKnown(id: string): boolean {
    return this.get(id) !== null;
  }

  family(id: string): DriverFamily | null {
    return this.get(id)?.family ?? null;
  }

  /** The hosts a connection of this driver may use (local flavors such as Ollama: the runner only). */
  hostsFor(id: string): HostKind[] {
    const d = this.get(id);
    if (!d) return [];
    const { flavor } = splitDriverId(id);
    return d.family === "api" && isFlavor(flavor) && FLAVORS[flavor].local ? ["runner"] : d.hosts;
  }
}

/** The registry every host uses: the default agent drivers plus the api drivers. */
export const defaultRuntime = () => new RuntimeRegistry(defaultDrivers());
