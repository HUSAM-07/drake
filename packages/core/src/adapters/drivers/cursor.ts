// Cursor driver: the unmodified `cursor-agent` CLI, signed in with the user's own Cursor plan
// (`cursor-agent login`). We only start it and read its stream-json output
// (cursor.com/docs/cli/reference/output-format). Cursor's docs now call the binary `agent`, but
// the installer still links `cursor-agent`, and `agent` is a common name other CLIs take too
// (Grok installs one), so we call the unambiguous name.
//
// One process per turn, like Claude Code: `cursor-agent --print --output-format stream-json`,
// continuing the chat with `--resume <session_id>`. Plan turns use Cursor's own `--mode plan`;
// build turns add `--force` (apply edits and run commands) unless the session declines.
import type { AgentDriver, AgentEvent, AgentSession, DriverStatus, ItemKind, SessionOptions, TurnInput } from "../agent";
import { Channel, type ProcessHandle, type ProcessHost } from "../process";
import { failedTurn } from "../../runtime/failure";

const MAX_OUTPUT = 4000;
const clip = (s: string) => (s.length > MAX_OUTPUT ? `${s.slice(0, MAX_OUTPUT)}…` : s);

export function cursorArgs(input: TurnInput, opts: Pick<SessionOptions, "model" | "approvals">, resume: string | null): string[] {
  // --trust: headless runs can't answer the "trust this workspace?" prompt; the worktree is ours.
  const args = ["--print", "--output-format", "stream-json", "--trust"];
  if (input.mode === "plan") args.push("--mode", "plan");
  else if (opts.approvals !== "decline") args.push("--force");
  if (resume) args.push("--resume", resume);
  if (opts.model) args.push("--model", opts.model);
  args.push(input.prompt);
  return args;
}

/** A tool call's key (`readToolCall`, `function`…) and body. */
function toolOf(call: any): { key: string; body: any } {
  const key = call && typeof call === "object" ? (Object.keys(call)[0] ?? "tool") : "tool";
  return { key, body: call?.[key] ?? {} };
}

const kindOf = (key: string): ItemKind => (/shell|terminal|command/i.test(key) ? "command" : /write|edit|delete/i.test(key) ? "file_change" : /web|fetch/i.test(key) ? "web" : "tool");

function describe(key: string, body: any): string {
  const a = body?.args ?? {};
  if (key === "function") return String(body?.name ?? "tool");
  return String(a.path ?? a.command ?? a.pattern ?? a.query ?? a.url ?? key.replace(/ToolCall$/, ""));
}

function resultOutput(result: any): string {
  const s = result?.success;
  if (!s) return typeof result?.error === "string" ? result.error : (result?.error?.message ?? "");
  return String(s.content ?? s.stdout ?? s.output ?? (s.path ? `wrote ${s.path}` : ""));
}

/** Maps one stream-json line to events. `turn` and `n` number the turn's messages. */
export function mapCursorLine(line: string, state: { turn: number; messages: number }): { events: AgentEvent[]; sessionId?: string } {
  let msg: any;
  try {
    msg = JSON.parse(line);
  } catch {
    return { events: [] };
  }
  const sid = typeof msg.session_id === "string" ? msg.session_id : undefined;
  if (msg.type === "system" && msg.subtype === "init") return { events: [{ type: "session.updated", sessionId: msg.session_id, model: msg.model }], sessionId: sid };
  if (msg.type === "assistant" && Array.isArray(msg.message?.content)) {
    const text = msg.message.content.map((c: any) => (c?.type === "text" ? String(c.text ?? "") : "")).join("");
    // Without --stream-partial-output each assistant event is one whole message between tool calls.
    return { events: text.trim() ? [{ type: "message.updated", id: `${sid ?? "cursor"}:${state.turn}:m${++state.messages}`, text, done: true }] : [], sessionId: sid };
  }
  if (msg.type === "tool_call" && msg.call_id) {
    const { key, body } = toolOf(msg.tool_call);
    const base = { type: "item.updated" as const, id: String(msg.call_id), kind: kindOf(key), name: key === "function" ? String(body?.name ?? "tool") : key.replace(/ToolCall$/, ""), detail: describe(key, body) };
    if (msg.subtype === "completed") {
      const ok = !!body?.result?.success;
      const output = resultOutput(body?.result);
      return { events: [{ ...base, status: ok ? "done" : "failed", ...(output ? { output: clip(output) } : {}) }], sessionId: sid };
    }
    return { events: [{ ...base, status: "running" }], sessionId: sid };
  }
  if (msg.type === "result") {
    const failed = msg.is_error === true || (msg.subtype && msg.subtype !== "success");
    const text = typeof msg.result === "string" ? msg.result : "";
    return { events: [{ type: "turn.terminal", status: failed ? "failed" : "completed", result: failed ? "" : text, ...(failed ? failedTurn(text || String(msg.subtype ?? "error")) : {}) }], sessionId: sid };
  }
  return { events: [] };
}

class CursorSession implements AgentSession {
  sessionId: string | null;
  private proc: ProcessHandle | null = null;
  private interrupted = false;
  private turns = 0;

  constructor(private opts: SessionOptions) {
    this.sessionId = opts.resume ?? null;
  }

  runTurn(input: TurnInput): AsyncIterable<AgentEvent> {
    const out = new Channel<AgentEvent>();
    void this.drive(input, out).finally(() => out.close());
    return out;
  }

  private async drive(input: TurnInput, out: Channel<AgentEvent>): Promise<void> {
    this.interrupted = false;
    const state = { turn: ++this.turns, messages: 0 };
    let done = false;
    let last = "";
    try {
      this.proc = await this.opts.host.spawn("cursor-agent", cursorArgs(input, this.opts, this.sessionId), { cwd: this.opts.cwd, env: this.opts.env });
      for await (const line of this.proc.lines) {
        const { events, sessionId } = mapCursorLine(line, state);
        if (sessionId) this.sessionId = sessionId;
        for (const e of events) {
          if (e.type === "message.updated") last = e.text;
          if (e.type === "turn.terminal") done = true;
          out.push(e);
        }
      }
      const code = await this.proc.exited;
      // The docs: a failed run may end without a result event; the reason is on stderr.
      if (!done) {
        const status = this.interrupted ? "interrupted" : "failed";
        out.push({ type: "turn.terminal", status, result: last, ...(this.interrupted ? {} : failedTurn(this.proc.stderr().trim().slice(-500) || `cursor-agent exited with code ${code}`)) });
      }
    } catch (err) {
      if (!done) out.push({ type: "turn.terminal", status: "failed", result: last, ...failedTurn((err as Error).message) });
    } finally {
      this.proc = null;
    }
  }

  async interrupt(): Promise<void> {
    this.interrupted = true;
    await this.proc?.kill();
  }

  async close(): Promise<void> {
    await this.interrupt();
  }
}

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/;

export const cursorDriver: AgentDriver = {
  id: "cursor",
  label: "Cursor",
  vendor: "cursor",
  login: { command: "cursor-agent login" },
  capabilities: {
    hosts: ["node"],
    subscriptionLogin: true,
    resume: true,
    interrupt: true,
    // One process per turn: steering is an interrupt and a new turn on the same chat.
    turns: { interrupt: true, steer: "restart", queue: true },
    sessions: { resume: true, modelSwitchInSession: true, fork: false },
    // --mode plan and --force are Cursor's own; print mode has no approval channel.
    approvals: { structured: false, modes: ["plan", "full"] },
    planning: { planMode: true, emitsPlan: false, questions: false },
    context: { systemPrompt: "none", mcpTools: false, images: false },
    // Whole messages (no --stream-partial-output); thinking is suppressed in print mode.
    streaming: { text: false, reasoning: false, toolOutput: true },
  },

  async probe(host: ProcessHost): Promise<DriverStatus> {
    const v = await host.exec("cursor-agent --version", { timeoutMs: 20_000 }).catch(() => null);
    if (!v || v.exitCode !== 0) return { installed: false, version: null, signedIn: null };
    const version = /\d+[.\d]*[-\w.]*/.exec(v.stdout)?.[0] ?? null;
    const s = await host.exec("cursor-agent status", { timeoutMs: 20_000 }).catch(() => null);
    const text = `${s?.stdout ?? ""}${s?.stderr ?? ""}`;
    return { installed: true, version, signedIn: s ? s.exitCode === 0 && !/not (logged|signed) in|log ?in required|unauthenticated/i.test(text) : null, account: EMAIL.exec(text)?.[0] ?? null };
  },

  openSession: (opts) => new CursorSession(opts),
};
