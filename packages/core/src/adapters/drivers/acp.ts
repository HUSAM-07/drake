// ACP driver: any agent that speaks the Agent Client Protocol (agentclientprotocol.com) over stdio,
// JSON-RPC 2.0 one message per line. Gemini CLI, Grok, Goose and Qwen Code are flavors of it, and
// OpenCode reuses it (drivers/opencode.ts). The agents run unmodified with their own sign-in; we
// never call `authenticate` (it starts the vendor's browser flow), so a signed-out agent fails the
// turn with `unauthenticated` and the user signs in with the vendor's own command.
//
// One process per session: initialize → session/new (or session/load to resume) → session/prompt
// per turn. While a prompt runs the agent streams `session/update` notifications (message chunks,
// thoughts, tool calls, plans) and may ask `session/request_permission`, which we answer by the
// turn's policy. session/cancel interrupts; the prompt then resolves with stopReason "cancelled".
//
// Flavors follow T3 Code's rule: "Never add agent-id checks to the generic adapter." A flavor is
// data (command line, version and login commands, declared capabilities), never a branch here.
import type { AgentDriver, AgentEvent, AgentSession, DriverCapabilities, DriverId, DriverStatus, ItemKind, ItemStatus, SessionOptions, TurnInput } from "../agent";
import { Channel, type ProcessHandle, type ProcessHost } from "../process";
import { failedTurn } from "../../runtime/failure";

const MAX_OUTPUT = 4000;
const clip = (s: string) => (s.length > MAX_OUTPUT ? `${s.slice(0, MAX_OUTPUT)}…` : s);

/** The ACP version we speak (the `protocolVersion` integer in initialize). */
export const ACP_PROTOCOL_VERSION = 1;

/** What makes one ACP agent different from another. Data only: the session code never asks which agent it is. */
export interface AcpAgentSpec {
  id: DriverId;
  label: string;
  vendor: string;
  /** The binary, and its arguments for ACP over stdio (with the model, when the agent takes it on the command line). */
  command: string;
  args(opts: { model?: string | null }): string[];
  /** Environment for the process (Goose takes its model from GOOSE_MODEL). */
  env?(opts: { model?: string | null }): Record<string, string>;
  /** Picks the model with `session/set_model` after the session opens (agents with no model flag). */
  setModel?: boolean;
  /** `session/set_mode` ids for our turn modes, for agents that enforce plan mode natively. */
  modes?: { plan: string; build: string };
  /** Read-only commands for the probe: the version, and a sign-in status where the CLI has one. */
  probe: {
    version: string;
    status?: { command: string; signedIn(out: { stdout: string; stderr: string; exitCode: number }): boolean | null; account?(out: { stdout: string }): string | null };
  };
  /** The vendor's own sign-in, run in a terminal on the user's machine (logout: its sign-out, where the CLI has one). */
  login: { command: string; remote?: string; logout?: string };
  /** How the user makes the agent ask before it runs tools, if it can be set to approve everything. */
  askSetting?: string;
  capabilities: DriverCapabilities;
}

type Rpc = { jsonrpc?: string; id?: number | string; method?: string; params?: any; result?: any; error?: { code?: number; message?: string; data?: unknown } };

/** A JSON-RPC error from the agent, with its code (-32000 is ACP's "Authentication required"). */
export class AcpError extends Error {
  constructor(
    message: string,
    readonly code: number | null,
  ) {
    super(message);
  }
}

const ACP_AUTH_REQUIRED = -32000;

/** A JSON-RPC error's text. The useful part is often in `data` (Grok: "Internal error" + data.message "API error (status 426…)"). */
function errorText(e: NonNullable<Rpc["error"]>, spec: AcpAgentSpec): string {
  const d = e.data as any;
  const detail = typeof d === "string" ? d : typeof d?.message === "string" ? d.message : typeof d?.details === "string" ? d.details : "";
  return [e.message || `${spec.label} request failed`, detail].filter(Boolean).join(": ");
}

const kindOf = (k: unknown): ItemKind => (k === "execute" ? "command" : k === "edit" || k === "delete" || k === "move" ? "file_change" : k === "fetch" ? "web" : k === "think" ? "reasoning" : "tool");
const statusOf = (s: unknown): ItemStatus => (s === "completed" ? "done" : s === "failed" ? "failed" : "running");
/** Tool kinds that only look: allowed even in a plan turn. */
const READ_KINDS = new Set(["read", "search", "think", "fetch"]);
/** Items that change the workspace: a plan turn mustn't run one it never asked about. */
const CHANGE_ITEMS = new Set<ItemKind>(["file_change", "command"]);

/** A tool call's text output: its text blocks, and the paths of its diffs. */
function contentText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return content
    .map((c: any) => (c?.type === "content" && c.content?.type === "text" ? String(c.content.text ?? "") : c?.type === "diff" ? `edited ${c.path ?? "a file"}` : ""))
    .filter(Boolean)
    .join("\n");
}

/** The failure for an error the agent returned, with a sign-in hint when it says we're signed out. */
function acpFailure(err: unknown, spec: AcpAgentSpec) {
  const code = err instanceof AcpError ? err.code : null;
  const message = (err as Error).message || "The agent failed";
  if (code === ACP_AUTH_REQUIRED) return failedTurn(`${message}. Sign in with \`${spec.login.command}\` on this machine.`);
  // Gemini answers a 429 with JSON-RPC code 429; treat it like the HTTP status it mirrors.
  return failedTurn(message, code === 429 ? { status: 429 } : {});
}

class AcpSession implements AgentSession {
  sessionId: string | null;
  private proc: ProcessHandle | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private reader: Promise<void> | null = null;
  /** Set while a turn runs: session/update notifications and agent requests go to it. */
  private turn: { update(u: any): void; request(m: Rpc): void } | null = null;
  private loadSession = false;
  private mode: string | null = null;
  private prompting = false;
  private interrupted = false;
  private turns = 0;

  constructor(
    private spec: AcpAgentSpec,
    private opts: SessionOptions,
  ) {
    this.sessionId = opts.resume ?? null;
  }

  private send(m: Rpc): Promise<void> {
    return this.proc ? this.proc.write(JSON.stringify({ jsonrpc: "2.0", ...m })) : Promise.resolve();
  }

  private request(method: string, params: unknown): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params }).catch(reject);
    });
  }

  private async start(): Promise<void> {
    const { spec, opts } = this;
    const env = { ...(opts.env ?? {}), ...(spec.env?.(opts) ?? {}) };
    this.proc = await opts.host.spawn(spec.command, spec.args(opts), { cwd: opts.cwd, env });
    const proc = this.proc;
    this.reader = (async () => {
      for await (const line of proc.lines) {
        let m: Rpc;
        try {
          m = JSON.parse(line);
        } catch {
          continue; // a stray log line on stdout
        }
        if (m.id !== undefined && m.method === undefined) {
          const p = this.pending.get(Number(m.id));
          this.pending.delete(Number(m.id));
          if (m.error) p?.reject(new AcpError(errorText(m.error, spec), typeof m.error.code === "number" ? m.error.code : null));
          else p?.resolve(m.result);
        } else if (m.method === "session/update") this.turn?.update(m.params?.update ?? {});
        else if (m.method && m.id !== undefined) {
          if (this.turn) this.turn.request(m);
          // Nothing asked outside a turn may proceed (session/load replays history, it never asks).
          else void this.send({ id: m.id, result: { outcome: { outcome: "cancelled" } } });
        }
      }
      // A turn always has a request pending (the handshake or session/prompt): this ends it.
      for (const p of this.pending.values()) p.reject(new Error(proc.stderr().trim().slice(-500) || `${spec.command} exited`));
      this.pending.clear();
    })();
    // We read and write files through the agent's own tools, so we offer no fs or terminal methods.
    const init = await this.request("initialize", { protocolVersion: ACP_PROTOCOL_VERSION, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } });
    this.loadSession = init?.agentCapabilities?.loadSession === true;
    if (this.sessionId && this.loadSession) {
      // History replays as session/update while no turn listens; it's already in our trace.
      const loaded = await this.request("session/load", { sessionId: this.sessionId, cwd: opts.cwd, mcpServers: [] });
      this.mode = loaded?.modes?.currentModeId ?? null;
    } else {
      const created = await this.request("session/new", { cwd: opts.cwd, mcpServers: [] });
      this.sessionId = String(created?.sessionId ?? "") || null;
      this.mode = created?.modes?.currentModeId ?? null;
    }
    if (opts.model && spec.setModel) await this.request("session/set_model", { sessionId: this.sessionId, modelId: opts.model });
  }

  runTurn(input: TurnInput): AsyncIterable<AgentEvent> {
    const out = new Channel<AgentEvent>();
    void this.drive(input, out).finally(() => out.close());
    return out;
  }

  private async drive(input: TurnInput, out: Channel<AgentEvent>): Promise<void> {
    const t = ++this.turns;
    this.interrupted = false;
    // The message being streamed (a new one starts after each tool call) and the thought, if any.
    let msg: { id: string; text: string } | null = null;
    let thought: { id: string; text: string } | null = null;
    let segments = 0;
    let lastMessage = "";
    const items = new Map<string, { kind: ItemKind; name: string; detail: string; output?: string }>();
    // Without a native plan mode, a plan turn stays read-only only because we decline the agent's
    // requests. An agent set to approve everything never asks: the first change it starts without
    // asking stops the turn (Grok under `permission_mode = "always-approve"` writes in plan turns).
    const guarded = input.mode === "plan" && !this.spec.modes?.plan;
    const asked = new Set<string>();
    // Each call's ACP kind, from whichever update names it (Grok's tool_call has a title, no kind).
    const kinds = new Map<string, unknown>();
    let unasked: string | null = null;
    const guard = (id: string, u: any) => {
      if (typeof u.kind === "string") kinds.set(id, u.kind);
      const status = u.status;
      if (!guarded || unasked !== null || asked.has(id) || !CHANGE_ITEMS.has(kindOf(kinds.get(id))) || (status !== "in_progress" && status !== "completed")) return;
      unasked = items.get(id)?.detail || String(kinds.get(id));
      void this.send({ method: "session/cancel", params: { sessionId: this.sessionId } }).catch(() => {});
    };
    const unaskedFailure = () =>
      failedTurn(
        `${this.spec.label} ran "${unasked}" without asking, which is not allowed in a plan turn, so shipwith stopped it. ` +
          `${this.spec.label} is set to approve every tool call; check the workspace for changes. ` +
          `To plan with ${this.spec.label}, ${this.spec.askSetting ?? "set it to ask before it runs tools"}.`,
      );
    const endSegments = () => {
      if (msg) out.push({ type: "message.updated", id: msg.id, text: msg.text, done: true });
      if (thought) out.push({ type: "item.updated", id: thought.id, kind: "reasoning", name: "thinking", detail: clip(thought.text), status: "done" });
      msg = null;
      thought = null;
    };
    const item = (id: string, status: ItemStatus, patch: { kind?: unknown; title?: unknown; content?: unknown }) => {
      const prev = items.get(id);
      const output = contentText(patch.content);
      const next = {
        kind: prev?.kind ?? kindOf(patch.kind),
        name: prev?.name ?? (typeof patch.kind === "string" ? patch.kind : "tool"),
        detail: typeof patch.title === "string" && patch.title ? patch.title : (prev?.detail ?? ""),
        ...(output ? { output: clip(output) } : prev?.output ? { output: prev.output } : {}),
      };
      items.set(id, next);
      out.push({ type: "item.updated", id, ...next, status });
    };
    this.turn = {
      update: (u) => {
        switch (u.sessionUpdate) {
          case "agent_message_chunk": {
            if (u.content?.type !== "text" || typeof u.content.text !== "string") break;
            if (thought) endSegments();
            msg ??= { id: `${this.sessionId}:${t}:m${++segments}`, text: "" };
            msg.text += u.content.text;
            lastMessage = msg.text;
            out.push({ type: "message.updated", id: msg.id, text: msg.text, done: false });
            break;
          }
          case "agent_thought_chunk": {
            if (u.content?.type !== "text" || typeof u.content.text !== "string") break;
            if (msg) endSegments();
            thought ??= { id: `${this.sessionId}:${t}:r${++segments}`, text: "" };
            thought.text += u.content.text;
            out.push({ type: "item.updated", id: thought.id, kind: "reasoning", name: "thinking", detail: clip(thought.text), status: "running" });
            break;
          }
          case "tool_call":
            endSegments();
            if (!u.toolCallId) break;
            item(String(u.toolCallId), statusOf(u.status), u);
            guard(String(u.toolCallId), u);
            break;
          case "tool_call_update": {
            if (!u.toolCallId) break;
            const id = String(u.toolCallId);
            item(id, u.status ? statusOf(u.status) : "running", u);
            guard(id, u);
            break;
          }
          case "plan":
            out.push({ type: "plan.updated", steps: (u.entries ?? []).map((e: any) => ({ text: String(e.content ?? ""), status: e.status === "in_progress" || e.status === "completed" ? e.status : "pending" })) });
            break;
        }
      },
      request: (m) => {
        if (m.method !== "session/request_permission") {
          // We offered no fs or terminal capability, so nothing else should be asked.
          void this.send({ id: m.id, error: { code: -32601, message: `Method not found: ${m.method}` } });
          return;
        }
        const p = m.params ?? {};
        const call = p.toolCall ?? {};
        const id = String(call.toolCallId ?? m.id);
        asked.add(id);
        const looks = READ_KINDS.has(call.kind);
        // Plan turns only look; build turns accept inside the worktree unless the session declines.
        const accept = looks || (input.mode === "build" && this.opts.approvals !== "decline");
        const options: { optionId: string; kind: string }[] = Array.isArray(p.options) ? p.options : [];
        const pick = options.find((o) => o.kind === (accept ? "allow_once" : "reject_once")) ?? options.find((o) => o.kind?.startsWith(accept ? "allow" : "reject"));
        endSegments();
        // Some agents ask before announcing the call; the request is the call's first sighting.
        if (!items.has(id)) item(id, "running", call);
        out.push({ type: "request.updated", id, kind: call.kind === "execute" ? "command" : kindOf(call.kind) === "file_change" ? "file_change" : "permission", detail: String(call.title ?? ""), status: accept && pick ? "accepted" : "declined" });
        if (!(accept && pick)) item(id, "failed", {});
        void this.send({ id: m.id, result: { outcome: pick ? { outcome: "selected", optionId: pick.optionId } : { outcome: "cancelled" } } });
      },
    };
    try {
      if (!this.proc) await this.start();
      if (this.sessionId) out.push({ type: "session.updated", sessionId: this.sessionId, model: this.opts.model ?? undefined });
      const want = this.spec.modes?.[input.mode];
      if (want && want !== this.mode) {
        await this.request("session/set_mode", { sessionId: this.sessionId, modeId: want });
        this.mode = want;
      }
      if (this.interrupted) {
        out.push({ type: "turn.terminal", status: "interrupted", result: "" });
        return;
      }
      this.prompting = true;
      const res = await this.request("session/prompt", { sessionId: this.sessionId, prompt: [{ type: "text", text: input.prompt }] });
      endSegments();
      const stop = res?.stopReason;
      if (unasked !== null) out.push({ type: "turn.terminal", status: "failed", result: lastMessage, ...unaskedFailure() });
      else if (stop === "cancelled") out.push({ type: "turn.terminal", status: "interrupted", result: lastMessage });
      else if (stop === "refusal") out.push({ type: "turn.terminal", status: "failed", result: lastMessage, ...failedTurn(`${this.spec.label} refused the request`) });
      // end_turn, max_tokens and max_turn_requests all end the turn with what the agent did.
      else out.push({ type: "turn.terminal", status: "completed", result: lastMessage });
    } catch (err) {
      endSegments();
      if (unasked !== null) out.push({ type: "turn.terminal", status: "failed", result: lastMessage, ...unaskedFailure() });
      else out.push({ type: "turn.terminal", status: this.interrupted ? "interrupted" : "failed", result: lastMessage, ...(this.interrupted ? {} : acpFailure(err, this.spec)) });
    } finally {
      this.prompting = false;
      this.turn = null;
    }
  }

  async interrupt(): Promise<void> {
    this.interrupted = true;
    if (this.prompting && this.sessionId) await this.send({ method: "session/cancel", params: { sessionId: this.sessionId } }).catch(() => {});
  }

  async close(): Promise<void> {
    const proc = this.proc;
    this.proc = null;
    if (!proc) return;
    await proc.closeStdin().catch(() => {});
    await proc.kill().catch(() => {});
    await this.reader?.catch(() => {});
  }
}

const VERSION = /\d+\.\d+(?:\.\d+)?(?:[-+][\w.]+)?/;

/** An agent driver for an ACP agent. */
export function acpAgent(spec: AcpAgentSpec): AgentDriver {
  return {
    id: spec.id,
    label: spec.label,
    vendor: spec.vendor,
    login: spec.login,
    capabilities: spec.capabilities,
    // initialize only says which sign-in methods exist, not whether one is active, so without a
    // status command auth stays unknown. Never `authenticate`, never `session/new` (T3 Code).
    async probe(host: ProcessHost): Promise<DriverStatus> {
      const v = await host.exec(spec.probe.version, { timeoutMs: 20_000 }).catch(() => null);
      if (!v || v.exitCode !== 0) return { installed: false, version: null, signedIn: null };
      const version = VERSION.exec(v.stdout)?.[0] ?? null;
      const st = spec.probe.status;
      if (!st) return { installed: true, version, signedIn: null };
      const s = await host.exec(st.command, { timeoutMs: 20_000 }).catch(() => null);
      return { installed: true, version, signedIn: s ? st.signedIn(s) : null, account: s ? (st.account?.(s) ?? null) : null };
    },
    openSession: (opts) => new AcpSession(spec, opts),
  };
}

// ---------------------------------------------------------------- flavors

export type AcpFlavorId = "gemini" | "grok" | "goose" | "qwen";

/** What every ACP agent does the same way; flavors override what differs. */
const base = (o: { resume: boolean; planMode?: boolean; emitsPlan?: boolean; modes: DriverCapabilities["approvals"]["modes"]; reasoning?: boolean }): DriverCapabilities => ({
  hosts: ["node"],
  subscriptionLogin: true,
  resume: o.resume,
  interrupt: true,
  // One long-lived process per session: steering is session/cancel and a new prompt.
  turns: { interrupt: true, steer: "restart", queue: true },
  sessions: { resume: o.resume, modelSwitchInSession: false, fork: false },
  // session/request_permission is structured; we answer it by the turn's policy.
  approvals: { structured: true, modes: o.modes },
  planning: { planMode: o.planMode ?? false, emitsPlan: o.emitsPlan ?? false, questions: false },
  context: { systemPrompt: "none", mcpTools: false, images: false },
  streaming: { text: true, reasoning: o.reasoning ?? true, toolOutput: true },
});

const modelFlag = (model?: string | null) => (model ? ["--model", model] : []);

export const ACP_FLAVORS: Record<AcpFlavorId, AcpAgentSpec> = {
  // Gemini CLI 0.23: `--experimental-acp`. initialize says loadSession: false, so no resume; it has no
  // ACP modes, so plan turns rely on rejecting its edit and shell permission requests.
  gemini: {
    id: "acp:gemini",
    label: "Gemini CLI",
    vendor: "google",
    command: "gemini",
    args: ({ model }) => [...modelFlag(model), "--experimental-acp"],
    probe: { version: "gemini --version" },
    // Gemini signs in from its own first-run screen.
    login: { command: "gemini" },
    capabilities: base({ resume: false, modes: ["ask"] }),
  },
  // Grok CLI: `grok agent [--model M] stdio`. loadSession: true; no ACP modes.
  grok: {
    id: "acp:grok",
    label: "Grok",
    vendor: "xai",
    command: "grok",
    args: ({ model }) => ["agent", ...modelFlag(model), "stdio"],
    probe: { version: "grok --version" },
    login: { command: "grok login", remote: "grok login --device-auth", logout: "grok logout" },
    askSetting: 'set `permission_mode = "ask"` under `[ui]` in ~/.grok/config.toml',
    capabilities: base({ resume: true, modes: ["ask"] }),
  },
  // Goose ≥ 1.8: `goose acp`. The model comes from goose's config or GOOSE_MODEL. Not recorded yet
  // (not installed on the recording machine), so it declares only what the protocol guarantees.
  goose: {
    id: "acp:goose",
    label: "Goose",
    vendor: "block",
    command: "goose",
    args: () => ["acp"],
    env: ({ model }): Record<string, string> => (model ? { GOOSE_MODEL: model } : {}),
    probe: { version: "goose --version" },
    login: { command: "goose configure" },
    capabilities: base({ resume: false, modes: ["ask"], reasoning: false }),
  },
  // Qwen Code: `qwen --acp`. Not recorded yet (not installed on the recording machine).
  qwen: {
    id: "acp:qwen",
    label: "Qwen Code",
    vendor: "qwen",
    command: "qwen",
    args: ({ model }) => [...modelFlag(model), "--acp"],
    probe: { version: "qwen --version" },
    login: { command: "qwen" },
    capabilities: base({ resume: false, modes: ["ask"] }),
  },
};

export const ACP_FLAVOR_IDS = Object.keys(ACP_FLAVORS) as AcpFlavorId[];

/** Every ACP flavor as a driver (`acp:gemini`, `acp:grok`…). */
export const acpDrivers = (): AgentDriver[] => ACP_FLAVOR_IDS.map((f) => acpAgent(ACP_FLAVORS[f]));
