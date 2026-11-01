// AgentDriver: one coding agent (Claude Code, Codex, our own harness…) behind one interface,
// after T3 Code's ProviderAdapterV2. A driver opens a session on a ProcessHost and runs turns;
// every turn yields the same normalised AgentEvent union whatever the agent, so the pipeline,
// the trace and the UI never learn a driver's wire format.
//
// Events are upserts of entities (a message, a command, a file change), not deltas: the latest
// event for an id is its current state. Only output.delta is a delta (not persisted).
import type { ApiDriverId } from "../runtime/api";
import type { FlavorId } from "../runtime/flavors";
import type { AcpFlavorId } from "./drivers/acp";
import type { Capabilities, RunFailure } from "../runtime/types";
import type { ProcessHost, ProcessHostKind } from "./process";

// The runtime layer's types live in runtime/; these re-exports keep old imports working.
export type { AgentProbe, AuthState, Capabilities, FailureReason, RunFailure, RuntimeMode } from "../runtime/types";

/** The agent drivers this build has. Runner protocol v4 accepts any `driver[:flavor]` id (runtime/registry.ts). */
export type DriverId = "claude-code" | "codex" | "shipwith" | "opencode" | "cursor" | `acp:${AcpFlavorId}`;

export type ItemKind = "command" | "file_change" | "tool" | "reasoning" | "web";
export type ItemStatus = "running" | "done" | "failed";

export type AgentEvent =
  | { type: "session.updated"; sessionId: string; model?: string }
  | { type: "message.updated"; id: string; text: string; done: boolean }
  | { type: "item.updated"; id: string; kind: ItemKind; name: string; detail: string; status: ItemStatus; output?: string }
  | { type: "output.delta"; itemId: string; delta: string }
  | { type: "request.updated"; id: string; kind: "command" | "file_change" | "permission"; detail: string; status: "pending" | "accepted" | "declined" }
  | { type: "plan.updated"; steps: { text: string; status: "pending" | "in_progress" | "completed" }[] }
  | { type: "usage.updated"; tokensIn: number; tokensOut: number; cachedTokens: number; costUsd: number | null }
  /** `error` is redacted; `failure` says why, the same way for every driver (usage_limit carries resetAt). */
  | { type: "turn.terminal"; status: "completed" | "interrupted" | "failed"; result: string; error?: string; failure?: RunFailure };

/** plan: read-only, ends with a written spec. build: may edit files and run commands in cwd. */
export type TurnMode = "plan" | "build";

export interface TurnInput {
  prompt: string;
  mode: TurnMode;
}

/** The runtime matrix (runtime/capabilities.ts) plus where the driver may run. */
export interface DriverCapabilities extends Capabilities {
  /** Hosts this driver may run on. Codex is local only until OpenAI approves hosted sign-in. */
  hosts: ProcessHostKind[];
  /** Uses the user's own subscription login (Claude Max, ChatGPT plan) rather than an API key. */
  subscriptionLogin: boolean;
  resume: boolean;
  interrupt: boolean;
}

export interface DriverStatus {
  installed: boolean;
  version: string | null;
  /** Signed in to the agent's own account (we never see the credentials). */
  signedIn: boolean | null;
  account?: string | null;
}

export interface SessionOptions {
  host: ProcessHost;
  cwd: string;
  /** A previous session to continue (Claude Code session id, Codex thread id). */
  resume?: string | null;
  model?: string | null;
  /** auto: accept the agent's approval requests inside cwd (the worktree is the sandbox). */
  approvals?: "auto" | "decline";
  env?: Record<string, string>;
  /** API-key drivers (shipwith): the connection's driver, key and model, sent with the job. Without `driver`: OpenRouter (runners before protocol 4). */
  llm?: JobLlm | null;
  /** Paths the agent's own file tools must not touch (the runner's credentials), where the driver supports it. */
  denyPaths?: string[];
  /**
   * A chat turn for a shipwith bot, instead of coding: the bot's persona appended to the agent's
   * own system prompt, shipwith's tools from its MCP server, and every permission prompt answered
   * by shipwith's approval tool. Drivers without chat support fail the turn.
   */
  chat?: { system: string; mcpConfigPath: string; permission: "auto" | "manual" | "plan" | "bypass" };
  /** A coding turn (pipeline v2): shipwith's task tools over MCP, for drivers with `context.mcpTools`. */
  mcpConfigPath?: string;
}

/** The api connection a shipwith job runs on, resolved by the server when the job is sent. */
export interface JobLlm {
  apiKey: string;
  baseUrl: string;
  model: string;
  driver?: ApiDriverId;
  flavor?: FlavorId | null;
}

export interface AgentSession {
  /** The driver's own session id once known (for resume), else null. */
  readonly sessionId: string | null;
  runTurn(input: TurnInput): AsyncIterable<AgentEvent>;
  interrupt(): Promise<void>;
  close(): Promise<void>;
}

export interface AgentDriver {
  id: DriverId;
  label: string;
  /** Who makes the agent (anthropic, openai, google…). */
  vendor: string;
  /** The vendor's own sign-in, run in a terminal on the user's machine (remote: device auth; logout: its sign-out). */
  login?: { command: string; remote?: string; logout?: string };
  capabilities: DriverCapabilities;
  probe(host: ProcessHost): Promise<DriverStatus>;
  openSession(opts: SessionOptions): AgentSession;
}

/** The agent's read-only tools, which never ask (it runs them without a permission prompt). */
export const AGENT_READ_TOOLS = ["Read", "Glob", "Grep", "LS", "TodoWrite", "WebSearch", "WebFetch", "NotebookRead"];
/** The MCP server name the agent sees shipwith's tools under (`mcp__shipwith__<tool>`). */
export const AGENT_MCP_SERVER = "shipwith";

export const DRIVER_LABELS: Record<DriverId, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  shipwith: "shipwith agent",
  opencode: "OpenCode",
  cursor: "Cursor",
  "acp:gemini": "Gemini CLI",
  "acp:grok": "Grok",
  "acp:goose": "Goose",
  "acp:qwen": "Qwen Code",
};

/** The registry: drivers by id, so hosts and the pipeline pick one by name. */
export class DriverRegistry {
  private drivers = new Map<DriverId, AgentDriver>();
  register(d: AgentDriver): this {
    this.drivers.set(d.id, d);
    return this;
  }
  get(id: DriverId): AgentDriver {
    const d = this.drivers.get(id);
    if (!d) throw new Error(`No agent driver "${id}"`);
    return d;
  }
  has(id: string): id is DriverId {
    return this.drivers.has(id as DriverId);
  }
  list(): AgentDriver[] {
    return [...this.drivers.values()];
  }
  /** The drivers allowed on a host kind. */
  forHost(kind: ProcessHostKind): AgentDriver[] {
    return this.list().filter((d) => d.capabilities.hosts.includes(kind) || kind === "fake");
  }
}

/** A message still being written (its text so far): streamed to whoever is watching, never stored. */
export const isDraft = (e: AgentEvent): e is Extract<AgentEvent, { type: "message.updated" }> => e.type === "message.updated" && !e.done;

/** Events that stream to clients but aren't kept: tool output as it comes, and drafts. */
export const isEphemeral = (e: AgentEvent) => e.type === "output.delta" || isDraft(e);

/** A draft bigger than this isn't streamed (one runner event is at most 16 KB); the finished message still comes. */
const MAX_DRAFT = 15 * 1024;

/**
 * Sends a message's drafts at most every `ms` (the latest text wins), so a model streaming tokens
 * doesn't send a frame per token. Every other event first sends the drafts waiting, and all go out
 * in order. `drain` sends what's left and waits for it.
 */
export function throttleDrafts(emit: (e: AgentEvent) => void | Promise<void>, ms = 100) {
  const waiting = new Map<string, AgentEvent>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<void> = Promise.resolve();
  const send = (e: AgentEvent) =>
    (chain = chain
      .then(async () => {
        await emit(e);
      })
      .catch(() => {}));
  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    for (const e of waiting.values()) send(e);
    waiting.clear();
  };
  return {
    emit(e: AgentEvent): Promise<void> {
      if (e.type === "message.updated" && !e.done) {
        if (JSON.stringify(e).length <= MAX_DRAFT) waiting.set(e.id, e);
        timer ??= setTimeout(flush, ms);
        return chain;
      }
      if (e.type === "message.updated") waiting.delete(e.id); // finished: its last draft is moot
      flush();
      return send(e);
    },
    async drain(): Promise<void> {
      flush();
      await chain;
    },
  };
}

/** Collects a turn: the final result text, the session's usage and the terminal status. */
export async function collectTurn(events: AsyncIterable<AgentEvent>, onEvent?: (e: AgentEvent) => void | Promise<void>) {
  let terminal: Extract<AgentEvent, { type: "turn.terminal" }> = { type: "turn.terminal", status: "failed", result: "", error: "The agent exited without finishing the turn" };
  let usage: Extract<AgentEvent, { type: "usage.updated" }> | null = null;
  let lastMessage = "";
  for await (const e of events) {
    await onEvent?.(e);
    if (e.type === "usage.updated") usage = e;
    if (e.type === "message.updated") lastMessage = e.text;
    if (e.type === "turn.terminal") terminal = e;
  }
  return { ...terminal, result: terminal.result || lastMessage, usage };
}
