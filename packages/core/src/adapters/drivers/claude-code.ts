// Claude Code driver: the unmodified `claude` binary, signed in with the user's own Claude plan or
// key through Anthropic's own flow (on their machine, or in their Computer). We never see or keep
// their credentials; we only start the binary and read its stream-json output.
//
// One process per turn: `claude -p <prompt> --output-format stream-json --verbose
// --include-partial-messages`, continuing the conversation with `--resume <session_id>`. The
// partial messages stream the reply's text as drafts while it's written. plan turns use `--permission-mode plan` (read-only);
// build turns accept edits and may run the listed tools inside the worktree.
import { AGENT_MCP_SERVER, AGENT_READ_TOOLS, type AgentDriver, type AgentEvent, type AgentSession, type DriverStatus, type ItemKind, type SessionOptions, type TurnInput } from "../agent";
import { Channel, type ProcessHandle, type ProcessHost } from "../process";
import { failedTurn } from "../../runtime/failure";

const BUILD_TOOLS = ["Bash", "Read", "Edit", "MultiEdit", "Write", "Glob", "Grep", "LS", "TodoWrite", "WebFetch", "WebSearch"];
const MAX_OUTPUT = 4000;

const kindOf = (tool: string): ItemKind =>
  tool === "Bash" ? "command" : /^(Edit|MultiEdit|Write|NotebookEdit)$/.test(tool) ? "file_change" : /^Web(Fetch|Search)$/.test(tool) ? "web" : "tool";

const clip = (s: string) => (s.length > MAX_OUTPUT ? `${s.slice(0, MAX_OUTPUT)}…` : s);

/** A one-line description of a tool call ("npm test", "src/app.ts"). */
function describe(tool: string, input: Record<string, unknown>): string {
  const s = (k: string) => (typeof input[k] === "string" ? (input[k] as string) : "");
  return s("command") || s("file_path") || s("path") || s("pattern") || s("url") || s("query") || s("description") || tool;
}

function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((c) => (typeof c?.text === "string" ? c.text : "")).join("");
  return "";
}

/** The bot's persona can be long; argv has limits. */
const MAX_SYSTEM = 100_000;

export function claudeArgs(input: TurnInput, opts: Pick<SessionOptions, "model" | "denyPaths" | "chat" | "mcpConfigPath">, resume: string | null): string[] {
  const args = ["-p", input.prompt, "--output-format", "stream-json", "--verbose", "--include-partial-messages"];
  if (opts.chat) {
    // Only shipwith's MCP server: the user's own (~/.claude, some started with npx) would start on every turn.
    args.push("--strict-mcp-config");
    // shipwith's tools are reviewed by shipwith when they're called, so they never prompt here.
    // Anything else that would prompt (a shell command, an edit) asks shipwith's approval tool.
    args.push("--mcp-config", opts.chat.mcpConfigPath, "--append-system-prompt", opts.chat.system.slice(0, MAX_SYSTEM));
    args.push("--allowedTools", [`mcp__${AGENT_MCP_SERVER}`, ...AGENT_READ_TOOLS].join(","), "--permission-prompt-tool", `mcp__${AGENT_MCP_SERVER}__approve`);
    if (opts.chat.permission === "plan") args.push("--permission-mode", "plan");
  } else if (input.mode === "plan") args.push("--permission-mode", "plan");
  else {
    // A coding turn may get shipwith's task tools (report_acceptance, request_human…), always allowed.
    if (opts.mcpConfigPath) args.push("--mcp-config", opts.mcpConfigPath);
    args.push("--permission-mode", "acceptEdits", "--allowedTools", [...BUILD_TOOLS, ...(opts.mcpConfigPath ? [`mcp__${AGENT_MCP_SERVER}`] : [])].join(","));
  }
  // Claude's own file tools can't open these (the runner's credentials). Bash still runs as you:
  // see "Runner security" in docs/coding-agents.md.
  if (opts.denyPaths?.length) args.push("--disallowedTools", opts.denyPaths.flatMap((p) => [`Read(${p}/**)`, `Edit(${p}/**)`, `Write(${p}/**)`]).join(","));
  if (resume) args.push("--resume", resume);
  if (opts.model) args.push("--model", opts.model);
  return args;
}

/**
 * The text blocks of the message being written. Claude sends a message's blocks one per
 * `assistant` line, after their partial `stream_event`s; counting the text blocks of each message
 * gives a draft and its finished block the same id.
 */
export interface ClaudeStream {
  message: string;
  drafts: Map<number, { id: string; text: string }>;
  started: number;
  finished: number;
}

export const claudeStream = (): ClaudeStream => ({ message: "", drafts: new Map(), started: 0, finished: 0 });

function startMessage(stream: ClaudeStream, id: string) {
  Object.assign(stream, { message: id, started: 0, finished: 0 });
  stream.drafts.clear();
}

/**
 * Maps one stream-json line to events. `items` remembers tool calls so results can update them;
 * `stream` follows the message being written.
 */
export function mapClaudeLine(line: string, items: Map<string, { kind: ItemKind; name: string; detail: string }>, stream: ClaudeStream = claudeStream()): { events: AgentEvent[]; sessionId?: string } {
  let msg: any;
  try {
    msg = JSON.parse(line);
  } catch {
    return { events: [] };
  }
  const events: AgentEvent[] = [];
  if (msg.type === "system" && msg.subtype === "init") {
    return { events: [{ type: "session.updated", sessionId: msg.session_id, model: msg.model }], sessionId: msg.session_id };
  }
  if (msg.type === "stream_event") {
    const e = msg.event ?? {};
    if (e.type === "message_start") startMessage(stream, String(e.message?.id ?? "m"));
    if (e.type === "content_block_start" && e.content_block?.type === "text") stream.drafts.set(e.index, { id: `${stream.message}:${stream.started++}`, text: "" });
    const draft = stream.drafts.get(e.index);
    if (e.type === "content_block_delta" && e.delta?.type === "text_delta" && draft && typeof e.delta.text === "string") {
      draft.text += e.delta.text;
      if (draft.text.trim()) events.push({ type: "message.updated", id: draft.id, text: draft.text, done: false });
    }
    return { events };
  }
  if (msg.type === "assistant" && Array.isArray(msg.message?.content)) {
    const id = String(msg.message.id ?? "m");
    if (id !== stream.message) startMessage(stream, id);
    msg.message.content.forEach((block: any) => {
      if (block.type === "text") {
        const n = stream.finished++;
        if (block.text?.trim()) events.push({ type: "message.updated", id: `${id}:${n}`, text: block.text, done: true });
      }
      if (block.type === "tool_use") {
        const input = (block.input ?? {}) as Record<string, unknown>;
        if (block.name === "TodoWrite" && Array.isArray(input.todos)) {
          events.push({ type: "plan.updated", steps: (input.todos as any[]).map((t) => ({ text: String(t.content ?? t.activeForm ?? ""), status: t.status ?? "pending" })) });
        }
        const item = { kind: kindOf(block.name), name: block.name, detail: describe(block.name, input) };
        items.set(block.id, item);
        events.push({ type: "item.updated", id: block.id, ...item, status: "running" });
      }
    });
  }
  if (msg.type === "user" && Array.isArray(msg.message?.content)) {
    for (const block of msg.message.content) {
      if (block.type !== "tool_result") continue;
      const item = items.get(block.tool_use_id) ?? { kind: "tool" as ItemKind, name: "tool", detail: "" };
      events.push({ type: "item.updated", id: block.tool_use_id, ...item, status: block.is_error ? "failed" : "done", output: clip(resultText(block.content)) });
    }
  }
  if (msg.type === "result") {
    const u = msg.usage ?? {};
    const cached = (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    events.push({ type: "usage.updated", tokensIn: (u.input_tokens ?? 0) + cached, tokensOut: u.output_tokens ?? 0, cachedTokens: u.cache_read_input_tokens ?? 0, costUsd: typeof msg.total_cost_usd === "number" ? msg.total_cost_usd : null });
    const failed = msg.is_error || (msg.subtype && msg.subtype !== "success");
    // A usage limit arrives as an error result ("Claude AI usage limit reached|<epoch>", "5-hour limit reached ∙ resets 3pm").
    events.push({ type: "turn.terminal", status: failed ? "failed" : "completed", result: failed ? "" : typeof msg.result === "string" ? msg.result : "", ...(failed ? failedTurn(typeof msg.result === "string" && msg.result ? msg.result : String(msg.subtype ?? "error")) : {}) });
    return { events, sessionId: msg.session_id };
  }
  return { events };
}

class ClaudeSession implements AgentSession {
  sessionId: string | null;
  private proc: ProcessHandle | null = null;
  private interrupted = false;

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
    const items = new Map<string, { kind: ItemKind; name: string; detail: string }>();
    const stream = claudeStream();
    let done = false;
    try {
      this.proc = await this.opts.host.spawn("claude", claudeArgs(input, this.opts, this.sessionId), { cwd: this.opts.cwd, env: this.opts.env });
      for await (const line of this.proc.lines) {
        const { events, sessionId } = mapClaudeLine(line, items, stream);
        if (sessionId) this.sessionId = sessionId;
        for (const e of events) {
          if (e.type === "turn.terminal") done = true;
          out.push(e);
        }
      }
      const code = await this.proc.exited;
      if (!done) {
        const status = this.interrupted ? "interrupted" : "failed";
        out.push({ type: "turn.terminal", status, result: "", ...(this.interrupted ? {} : failedTurn(this.proc.stderr().trim().slice(-500) || `claude exited with code ${code}`)) });
      }
    } catch (err) {
      if (!done) out.push({ type: "turn.terminal", status: "failed", result: "", ...failedTurn((err as Error).message) });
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

export const claudeCodeDriver: AgentDriver = {
  id: "claude-code",
  label: "Claude Code",
  vendor: "anthropic",
  login: { command: "claude auth login", logout: "claude auth logout" },
  capabilities: {
    hosts: ["node", "container"],
    subscriptionLogin: true,
    resume: true,
    interrupt: true,
    // One process per turn: steering is an interrupt and a new turn on the same session.
    turns: { interrupt: true, steer: "restart", queue: true },
    sessions: { resume: true, modelSwitchInSession: true, fork: false },
    approvals: { structured: false, modes: ["plan", "auto-edits"] },
    planning: { planMode: true, emitsPlan: true, questions: false },
    context: { systemPrompt: "append", mcpTools: true, images: false },
    streaming: { text: true, reasoning: false, toolOutput: true },
  },

  async probe(host: ProcessHost): Promise<DriverStatus> {
    const v = await host.exec("claude --version", { timeoutMs: 20_000 }).catch(() => null);
    if (!v || v.exitCode !== 0) return { installed: false, version: null, signedIn: null };
    const version = v.stdout.trim().split(/\s+/)[0] || null;
    const s = await host.exec("claude auth status", { timeoutMs: 20_000 }).catch(() => null);
    let account: string | null = null;
    try {
      const j = JSON.parse(s?.stdout ?? "");
      account = j.email ?? j.account?.email ?? null;
    } catch {
      account = s?.stdout.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? null;
    }
    return { installed: true, version, signedIn: s ? s.exitCode === 0 : null, account };
  },

  openSession: (opts) => new ClaudeSession(opts),
};
