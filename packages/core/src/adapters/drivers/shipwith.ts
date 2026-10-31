// shipwith driver: our own coding agent, for people who bring an API key (any api connection:
// OpenRouter, Anthropic, any OpenAI-compatible flavor) rather than a Claude or ChatGPT plan. It's a
// tool-calling loop over the LLM interface, with tools that act on the worktree through the
// ProcessHost, so it runs wherever the job runs (the user's runner or their Computer) exactly like
// the Claude Code and Codex drivers. The connection's key arrives with the job.
//
// plan turns get read-only tools; build turns may also write and edit files and run commands.
import type { ChatMessage, ToolCall } from "../../types";
import { LLMError, type LLM, type ToolSchema } from "../../llm/base";
import { collectStream } from "../../llm/sse";
import { createApiLLM } from "../../runtime/api";
import { HARNESS_CAPABILITIES } from "../../runtime/capabilities";
import { failedTurn } from "../../runtime/failure";
import type { AgentDriver, AgentEvent, AgentSession, ItemKind, SessionOptions, TurnInput } from "../agent";
import { Channel, shq, type ProcessHost } from "../process";

const MAX_STEPS = 40;
const MAX_READ = 100_000;
const MAX_RESULT = 12_000;
const clip = (s: string, n = MAX_RESULT) => (s.length > n ? `${s.slice(0, n)}\n…[${s.length - n} more characters]` : s);

const tool = (name: string, description: string, properties: Record<string, unknown>, required: string[]): ToolSchema => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required, additionalProperties: false } },
});
const str = (description: string) => ({ type: "string", description });

const READ_TOOLS: ToolSchema[] = [
  tool("list_files", "List files and folders (two levels deep), skipping .git and node_modules.", { path: str("Folder, relative to the repo root. Default: the root.") }, []),
  tool("read_file", "Read a text file.", { path: str("File path, relative to the repo root.") }, ["path"]),
  tool("search", "Search file contents with a regular expression (ripgrep).", { pattern: str("Regular expression."), path: str("Folder to search. Default: the root.") }, ["pattern"]),
];
const BUILD_TOOLS: ToolSchema[] = [
  ...READ_TOOLS,
  tool("write_file", "Create or overwrite a file with the full content.", { path: str("File path, relative to the repo root."), content: str("The whole file.") }, ["path", "content"]),
  tool("edit_file", "Replace one exact, unique snippet in a file.", { path: str("File path."), old: str("Text to replace (must appear exactly once)."), new: str("Replacement text.") }, ["path", "old", "new"]),
  tool("shell", "Run a shell command in the repo root (tests, builds, git status…). Don't commit or push.", { command: str("The command.") }, ["command"]),
];

export function shipwithSystemPrompt(mode: TurnInput["mode"], cwd: string): string {
  return `You are shipwith's coding agent, working in a git repository checked out at ${cwd}.
${
  mode === "plan"
    ? "This is a planning turn: read what you need with the tools, but don't change anything. Your final reply is the deliverable."
    : "This is a build turn: make the change with write_file / edit_file, run the project's tests or build with shell when it has them, and fix what fails. Don't commit, push or open pull requests; shipwith does that. Finish with a short summary of what you changed."
}
Paths are relative to the repo root. Read a file before editing it. Keep changes focused on the task.`;
}

/** An absolute path inside the repo for a path the model gave, refusing anything that escapes it. */
export function repoPath(cwd: string, path: unknown): string {
  const root = cwd.replace(/\/$/, "");
  let p = typeof path === "string" && path.trim() ? path.trim() : ".";
  if (p.startsWith("/")) {
    if (p !== root && !p.startsWith(`${root}/`)) throw new Error(`${p} is outside the repository`);
    p = p.slice(root.length);
  }
  const parts: string[] = [];
  for (const seg of p.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg !== "..") parts.push(seg);
    else if (!parts.pop()) throw new Error(`${p} is outside the repository`);
  }
  return parts.length ? `${root}/${parts.join("/")}` : root;
}

const b64 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

async function writeFile(host: ProcessHost, cwd: string, file: string, content: string) {
  const dir = file.slice(0, file.lastIndexOf("/"));
  const r = await host.exec(`mkdir -p ${shq(dir)} && printf %s ${shq(b64(content))} | base64 --decode > ${shq(file)}`, { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr || `Couldn't write ${file}`);
}

/** Runs one tool call on the host. Returns the text the model sees, and how to show it. */
export async function runTool(host: ProcessHost, cwd: string, call: ToolCall): Promise<{ output: string; failed: boolean; kind: ItemKind; detail: string }> {
  let a: Record<string, unknown> = {};
  try {
    a = JSON.parse(call.function.arguments || "{}");
  } catch {
    return { output: "Arguments weren't valid JSON.", failed: true, kind: "tool", detail: call.function.name };
  }
  const name = call.function.name;
  try {
    switch (name) {
      case "list_files": {
        const dir = repoPath(cwd, a.path);
        const r = await host.exec(`find . -maxdepth 2 -not -path './.git*' -not -path '*/node_modules*' | sort | head -400`, { cwd: dir });
        return { output: r.exitCode === 0 ? r.stdout || "(empty)" : r.stderr, failed: r.exitCode !== 0, kind: "tool", detail: String(a.path ?? ".") };
      }
      case "read_file": {
        const r = await host.exec(`head -c ${MAX_READ} ${shq(repoPath(cwd, a.path))}`, { cwd });
        return { output: r.exitCode === 0 ? r.stdout : r.stderr || "Couldn't read it", failed: r.exitCode !== 0, kind: "tool", detail: String(a.path) };
      }
      case "search": {
        const dir = shq(repoPath(cwd, a.path));
        const pat = shq(String(a.pattern ?? ""));
        const r = await host.exec(`(command -v rg >/dev/null && rg -n --max-count 20 --max-columns 300 -- ${pat} ${dir} || grep -rnE --exclude-dir=.git --exclude-dir=node_modules -- ${pat} ${dir}) | head -200`, { cwd });
        return { output: r.stdout || "No matches", failed: false, kind: "tool", detail: String(a.pattern) };
      }
      case "write_file": {
        await writeFile(host, cwd, repoPath(cwd, a.path), String(a.content ?? ""));
        return { output: `Wrote ${a.path}`, failed: false, kind: "file_change", detail: String(a.path) };
      }
      case "edit_file": {
        const file = repoPath(cwd, a.path);
        const cur = await host.exec(`cat ${shq(file)}`, { cwd });
        if (cur.exitCode !== 0) return { output: `Can't read ${a.path}`, failed: true, kind: "file_change", detail: String(a.path) };
        const old = String(a.old ?? "");
        const count = old ? cur.stdout.split(old).length - 1 : 0;
        if (count !== 1) return { output: count ? `That text appears ${count} times; include more context so it's unique.` : "That text isn't in the file. Read it again.", failed: true, kind: "file_change", detail: String(a.path) };
        await writeFile(host, cwd, file, cur.stdout.replace(old, String(a.new ?? "")));
        return { output: `Edited ${a.path}`, failed: false, kind: "file_change", detail: String(a.path) };
      }
      case "shell": {
        const r = await host.exec(String(a.command ?? ""), { cwd, timeoutMs: 10 * 60_000 });
        return { output: `exit ${r.exitCode}\n${r.stdout}${r.stderr ? `\n[stderr]\n${r.stderr}` : ""}`, failed: r.exitCode !== 0, kind: "command", detail: String(a.command) };
      }
      default:
        return { output: `Unknown tool ${name}`, failed: true, kind: "tool", detail: name };
    }
  } catch (err) {
    return { output: (err as Error).message, failed: true, kind: "tool", detail: name };
  }
}

class ShipwithSession implements AgentSession {
  readonly sessionId: string | null = null;
  private stop = false;

  constructor(
    private opts: SessionOptions,
    private llm: LLM,
    private model: string,
  ) {}

  runTurn(input: TurnInput): AsyncIterable<AgentEvent> {
    const out = new Channel<AgentEvent>();
    void this.drive(input, out).finally(() => out.close());
    return out;
  }

  private async drive(input: TurnInput, out: Channel<AgentEvent>): Promise<void> {
    this.stop = false;
    const { host, cwd } = this.opts;
    const tools = input.mode === "plan" ? READ_TOOLS : BUILD_TOOLS;
    const messages: ChatMessage[] = [
      { role: "system", content: shipwithSystemPrompt(input.mode, cwd) },
      { role: "user", content: input.prompt },
    ];
    const usage = { tokensIn: 0, tokensOut: 0, cachedTokens: 0, costUsd: 0 };
    out.push({ type: "session.updated", sessionId: `shipwith:${this.model}`, model: this.model });
    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        if (this.stop) return out.push({ type: "turn.terminal", status: "interrupted", result: "" });
        const req = { model: this.model, messages, tools, cacheBreakpoints: [0] };
        // Streamed when the client can, so the reply shows as it's written; the same result either way.
        let streamed = "";
        const res = this.llm.stream
          ? await collectStream(this.llm.stream(req), this.model, (d) => {
              if (d.type !== "text") return;
              streamed += d.text;
              out.push({ type: "message.updated", id: `m${step}`, text: streamed, done: false });
            })
          : await this.llm.chat(req);
        usage.tokensIn += res.usage.promptTokens;
        usage.tokensOut += res.usage.completionTokens;
        usage.cachedTokens += res.usage.cachedTokens;
        usage.costUsd += res.usage.cost;
        out.push({ type: "usage.updated", ...usage });
        if (res.content.trim()) out.push({ type: "message.updated", id: `m${step}`, text: res.content, done: true });
        if (!res.toolCalls.length) return out.push({ type: "turn.terminal", status: "completed", result: res.content });
        messages.push({ role: "assistant", content: res.content || null, tool_calls: res.toolCalls });
        for (const call of res.toolCalls) {
          const allowed = tools.some((t) => t.function.name === call.function.name);
          out.push({ type: "item.updated", id: call.id, kind: "tool", name: call.function.name, detail: "", status: "running" });
          const r = allowed ? await runTool(host, cwd, call) : { output: `${call.function.name} isn't available in a ${input.mode} turn.`, failed: true, kind: "tool" as ItemKind, detail: call.function.name };
          out.push({ type: "item.updated", id: call.id, kind: r.kind, name: call.function.name, detail: r.detail, status: r.failed ? "failed" : "done", output: clip(r.output, 4000) });
          messages.push({ role: "tool", tool_call_id: call.id, content: clip(r.output) });
        }
      }
      out.push({ type: "turn.terminal", status: "failed", result: "", error: `Stopped after ${MAX_STEPS} steps without finishing` });
    } catch (err) {
      const e = err as Error;
      out.push({ type: "turn.terminal", status: "failed", result: "", ...failedTurn(e.message, e instanceof LLMError ? { status: e.status, retryAfter: e.retryAfter } : {}) });
    }
  }

  async interrupt(): Promise<void> {
    this.stop = true;
  }

  async close(): Promise<void> {
    this.stop = true;
  }
}

type LlmFactory = (llm: NonNullable<SessionOptions["llm"]>) => LLM;
/** The job's connection; without a driver (a job from a server before protocol 4) it's OpenRouter. */
const fromConnection: LlmFactory = (l) => createApiLLM({ driver: l.driver ?? "openrouter", flavor: l.flavor ?? null, apiKey: l.apiKey, baseUrl: l.baseUrl }, { appUrl: "https://app.shipwith.si" });

/** The driver; `makeLlm` is swappable for tests. */
export function makeShipwithDriver(makeLlm: LlmFactory = fromConnection): AgentDriver {
  return {
    id: "shipwith",
    label: "shipwith agent",
    vendor: "shipwith",
    capabilities: { ...HARNESS_CAPABILITIES, hosts: ["node", "container"], subscriptionLogin: false, resume: false, interrupt: true },
    // Built in: it needs nothing installed, only the API key that arrives with each job.
    probe: async () => ({ installed: true, version: "built-in", signedIn: null }),
    openSession(opts) {
      if (!opts.llm) throw new Error("The shipwith agent needs an API key (connect a model provider)");
      return new ShipwithSession(opts, makeLlm(opts.llm), opts.llm.model);
    },
  };
}

export const shipwithDriver = makeShipwithDriver();
