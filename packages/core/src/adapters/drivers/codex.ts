// Codex driver: `codex app-server`, JSON-RPC over stdio, as T3 Code drives it. It only runs on the
// user's own machine (the shipwith CLI runner) with their own `codex login`: OpenAI does not allow
// app-server auth in hosted services, so the Computer can't host it until OpenAI approves us for
// Sign in with ChatGPT.
//
// One app-server per session: initialize → thread/start (or thread/resume) → turn/start per turn,
// then notifications (item/*, turn/*, thread/tokenUsage/updated) until turn/completed. The server's
// approval requests are answered by the session's policy (auto-accept inside the worktree).
import type { AgentDriver, AgentEvent, AgentSession, DriverStatus, ItemKind, ItemStatus, SessionOptions, TurnInput } from "../agent";
import { Channel, type ProcessHandle, type ProcessHost } from "../process";
import { failedTurn } from "../../runtime/failure";

const MAX_OUTPUT = 4000;
const clip = (s: string) => (s.length > MAX_OUTPUT ? `${s.slice(0, MAX_OUTPUT)}…` : s);

type Rpc = { id?: number | string; method?: string; params?: any; result?: any; error?: { message?: string } };

const statusOf = (s: unknown): ItemStatus => (s === "completed" ? "done" : s === "failed" || s === "declined" ? "failed" : "running");

/** Maps a Codex thread item to our item event (null for items we don't show). */
export function mapCodexItem(item: any): AgentEvent | null {
  switch (item?.type) {
    case "agentMessage":
      return item.text?.trim() ? { type: "message.updated", id: item.id, text: item.text, done: item.status !== "inProgress" } : null;
    case "commandExecution":
      return { type: "item.updated", id: item.id, kind: "command", name: "shell", detail: Array.isArray(item.command) ? item.command.join(" ") : String(item.command ?? ""), status: statusOf(item.status), ...(item.aggregatedOutput ? { output: clip(item.aggregatedOutput) } : {}) };
    case "fileChange": {
      const paths = (item.changes ?? []).map((c: any) => c.path).filter(Boolean);
      return { type: "item.updated", id: item.id, kind: "file_change", name: "edit", detail: paths.join(", ") || "files", status: statusOf(item.status) };
    }
    case "mcpToolCall":
      return { type: "item.updated", id: item.id, kind: "tool", name: `${item.server ?? "mcp"}.${item.tool ?? "tool"}`, detail: item.tool ?? "", status: statusOf(item.status) };
    case "webSearch":
      return { type: "item.updated", id: item.id, kind: "web", name: "web_search", detail: item.query ?? "", status: "done" };
    default:
      return null;
  }
}

const APPROVALS = new Set(["item/commandExecution/requestApproval", "item/fileChange/requestApproval", "item/permissions/requestApproval"]);

class CodexSession implements AgentSession {
  sessionId: string | null;
  private proc: ProcessHandle | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private notify: ((m: Rpc) => void) | null = null;
  private turnId: string | null = null;
  private reader: Promise<void> | null = null;

  constructor(private opts: SessionOptions) {
    this.sessionId = opts.resume ?? null;
  }

  private request(method: string, params: unknown): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.proc!.write(JSON.stringify({ id, method, params })).catch(reject);
    });
  }

  private async start(): Promise<void> {
    this.proc = await this.opts.host.spawn("codex", ["app-server"], { cwd: this.opts.cwd, env: this.opts.env });
    const proc = this.proc;
    this.reader = (async () => {
      for await (const line of proc.lines) {
        let m: Rpc;
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        if (m.id !== undefined && m.method === undefined) {
          const p = this.pending.get(Number(m.id));
          this.pending.delete(Number(m.id));
          if (m.error) p?.reject(new Error(m.error.message ?? "Codex request failed"));
          else p?.resolve(m.result);
        } else this.notify?.(m);
      }
      for (const p of this.pending.values()) p.reject(new Error(proc.stderr().trim().slice(-500) || "codex app-server exited"));
      this.pending.clear();
      this.notify?.({ method: "process/exited" });
    })();
    await this.request("initialize", { clientInfo: { name: "shipwith", title: "shipwith", version: "1" } });
    await this.proc.write(JSON.stringify({ method: "initialized" }));
    const thread = this.sessionId
      ? await this.request("thread/resume", { threadId: this.sessionId })
      : await this.request("thread/start", { cwd: this.opts.cwd, ...(this.opts.model ? { model: this.opts.model } : {}), approvalPolicy: "on-request" });
    this.sessionId = thread?.thread?.id ?? thread?.threadId ?? this.sessionId;
  }

  runTurn(input: TurnInput): AsyncIterable<AgentEvent> {
    const out = new Channel<AgentEvent>();
    void this.drive(input, out).finally(() => out.close());
    return out;
  }

  private async drive(input: TurnInput, out: Channel<AgentEvent>): Promise<void> {
    let lastMessage = "";
    /** Agent messages being written, by item id: Codex streams their text as deltas. */
    const drafts = new Map<string, string>();
    try {
      if (!this.proc) await this.start();
      if (this.sessionId) out.push({ type: "session.updated", sessionId: this.sessionId, model: this.opts.model ?? undefined });
      const finished = new Promise<void>((resolve) => {
        this.notify = (m) => {
          const p = m.params ?? {};
          if (m.method && APPROVALS.has(m.method) && m.id !== undefined) {
            const accept = this.opts.approvals !== "decline" && input.mode === "build";
            const rid = String(p.itemId ?? m.id);
            out.push({ type: "request.updated", id: rid, kind: m.method.includes("fileChange") ? "file_change" : m.method.includes("permissions") ? "permission" : "command", detail: String(p.command ?? p.reason ?? ""), status: accept ? "accepted" : "declined" });
            void this.proc?.write(JSON.stringify({ id: m.id, result: { decision: accept ? "accept" : "decline" } }));
            return;
          }
          switch (m.method) {
            case "turn/started":
              this.turnId = p.turn?.id ?? this.turnId;
              break;
            case "item/started":
            case "item/completed": {
              const e = mapCodexItem(p.item);
              if (e?.type === "message.updated") lastMessage = e.text;
              if (e) out.push(e);
              break;
            }
            case "item/agentMessage/delta":
              if (p.itemId && typeof p.delta === "string") {
                const text = (drafts.get(p.itemId) ?? "") + p.delta;
                drafts.set(p.itemId, text);
                if (text.trim()) out.push({ type: "message.updated", id: p.itemId, text, done: false });
              }
              break;
            case "item/commandExecution/outputDelta":
              if (p.itemId && p.delta) out.push({ type: "output.delta", itemId: p.itemId, delta: p.delta });
              break;
            case "turn/plan/updated":
              out.push({ type: "plan.updated", steps: (p.plan ?? []).map((s: any) => ({ text: String(s.step ?? ""), status: s.status === "inProgress" ? "in_progress" : s.status ?? "pending" })) });
              break;
            case "thread/tokenUsage/updated": {
              const t = p.tokenUsage?.total ?? p.tokenUsage ?? {};
              out.push({ type: "usage.updated", tokensIn: t.inputTokens ?? 0, tokensOut: t.outputTokens ?? 0, cachedTokens: t.cachedInputTokens ?? 0, costUsd: null });
              break;
            }
            case "turn/completed": {
              const status = p.turn?.status === "interrupted" ? "interrupted" : p.turn?.status === "failed" ? "failed" : "completed";
              // codexErrorInfo names the kind ("usageLimitExceeded", "unauthorized"); the message has the reset time.
              const why = [p.turn?.error?.message ?? "Codex turn failed", typeof p.turn?.error?.codexErrorInfo === "string" ? `(${p.turn.error.codexErrorInfo})` : ""].join(" ").trim();
              out.push({ type: "turn.terminal", status, result: lastMessage, ...(status === "failed" ? failedTurn(why) : {}) });
              resolve();
              break;
            }
            case "process/exited":
              out.push({ type: "turn.terminal", status: "failed", result: lastMessage, ...failedTurn(this.proc?.stderr().trim().slice(-500) || "codex app-server exited") });
              resolve();
              break;
          }
        };
      });
      const sandboxPolicy = input.mode === "plan" ? { type: "readOnly" } : { type: "workspaceWrite", writableRoots: [this.opts.cwd], networkAccess: true };
      const turn = await this.request("turn/start", { threadId: this.sessionId, input: [{ type: "text", text: input.prompt }], cwd: this.opts.cwd, approvalPolicy: input.mode === "plan" ? "never" : "on-request", sandboxPolicy });
      this.turnId = turn?.turn?.id ?? this.turnId;
      await finished;
    } catch (err) {
      out.push({ type: "turn.terminal", status: "failed", result: lastMessage, ...failedTurn((err as Error).message) });
    } finally {
      this.notify = null;
    }
  }

  async interrupt(): Promise<void> {
    if (this.proc && this.sessionId && this.turnId) await this.request("turn/interrupt", { threadId: this.sessionId, turnId: this.turnId }).catch(() => {});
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

export const codexDriver: AgentDriver = {
  id: "codex",
  label: "Codex",
  vendor: "openai",
  login: { command: "codex login", remote: "codex login --device-auth", logout: "codex logout" },
  // Not "container": hosted app-server auth isn't permitted (see the header).
  capabilities: {
    hosts: ["node"],
    subscriptionLogin: true,
    resume: true,
    interrupt: true,
    turns: { interrupt: true, steer: "restart", queue: true },
    sessions: { resume: true, modelSwitchInSession: false, fork: false },
    // Approval requests are structured JSON-RPC; plan turns run in Codex's read-only sandbox.
    approvals: { structured: true, modes: ["plan", "auto"] },
    planning: { planMode: true, emitsPlan: true, questions: false },
    context: { systemPrompt: "none", mcpTools: false, images: false },
    streaming: { text: true, reasoning: false, toolOutput: true },
  },

  async probe(host: ProcessHost): Promise<DriverStatus> {
    const v = await host.exec("codex --version", { timeoutMs: 20_000 }).catch(() => null);
    if (!v || v.exitCode !== 0) return { installed: false, version: null, signedIn: null };
    const s = await host.exec("codex login status", { timeoutMs: 20_000 }).catch(() => null);
    const text = `${s?.stdout ?? ""}${s?.stderr ?? ""}`;
    return { installed: true, version: v.stdout.trim().split(/\s+/).pop() || null, signedIn: s ? s.exitCode === 0 && !/not logged in/i.test(text) : null, account: /chatgpt/i.test(text) ? "ChatGPT" : /api key/i.test(text) ? "API key" : null };
  },

  openSession: (opts) => new CodexSession(opts),
};
