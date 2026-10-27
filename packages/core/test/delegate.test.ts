// Chat turns on a plan: the run plan hands the turn to the user's own agent and waits for it,
// and the runner side runs Claude Code with shipwith's MCP server and approval tool.
import { describe, expect, it } from "vitest";
import { claudeArgs, claudeCodeDriver, DriverRegistry, runChatJob, runPlan, type ChatJob, type PlanIO, type ProcessHandle, type ProcessHost, type StepInput, type StepOutput } from "../src";

const job = (over: Partial<ChatJob> = {}): ChatJob => ({
  op: "chat",
  jobId: "job_abc123",
  botId: "bot_1",
  driver: "claude-code",
  prompt: "what's next?",
  primer: "User: hi\n\nYou: hello",
  system: "You are Primary.",
  model: "sonnet",
  resume: null,
  permission: "auto",
  mcp: { url: "https://app.shipwith.si/api/mcp", token: "mcp1.secret.sig" },
  ...over,
});

const handle = (lines: string[], code = 0, stderr = "", onWrite?: (l: string) => void): ProcessHandle => ({
  lines: (async function* () {
    yield* lines;
  })(),
  write: async (l) => onWrite?.(l),
  closeStdin: async () => {},
  kill: async () => {},
  exited: Promise.resolve(code),
  stderr: () => stderr,
});

/** A host where `claude` answers from a script and everything else succeeds. */
function chatHost(claude: (args: string[], call: number) => { lines: object[]; code?: number; stderr?: string }) {
  const written: string[] = [];
  const execs: string[] = [];
  const calls: string[][] = [];
  const host: ProcessHost = {
    kind: "fake",
    async spawn(cmd, args) {
      if (cmd === "sh") return handle([], 0, "", (l) => written.push(l));
      calls.push(args);
      const r = claude(args, calls.length);
      return handle(r.lines.map((l) => JSON.stringify(l)), r.code ?? 0, r.stderr ?? "");
    },
    async exec(command) {
      execs.push(command);
      return { stdout: "", stderr: "", exitCode: 0 };
    },
    async readFileBase64() {
      return "";
    },
  };
  return { host, written, execs, calls };
}

const answer = (session: string, text: string) => [
  { type: "system", subtype: "init", session_id: session, model: "claude-sonnet-5-5" },
  { type: "assistant", message: { id: "m1", content: [{ type: "text", text }] } },
  { type: "result", subtype: "success", is_error: false, result: text, session_id: session, usage: { input_tokens: 10, output_tokens: 5 } },
];

describe("claude code chat turns", () => {
  it("runs with shipwith's MCP config, persona and approval tool, never the token on argv", () => {
    const args = claudeArgs({ prompt: "hi", mode: "build" }, { model: "sonnet", chat: { system: "You are Primary.", mcpConfigPath: "/w/chat/bot_1/.shipwith-mcp-job_1.json", permission: "auto" } }, "sess_1");
    const at = (f: string) => args[args.indexOf(f) + 1];
    expect(at("--mcp-config")).toBe("/w/chat/bot_1/.shipwith-mcp-job_1.json");
    expect(at("--append-system-prompt")).toBe("You are Primary.");
    expect(at("--permission-prompt-tool")).toBe("mcp__shipwith__approve");
    expect(at("--allowedTools").split(",")).toEqual(expect.arrayContaining(["mcp__shipwith", "Read", "Grep"]));
    for (const t of ["Bash", "Edit", "Write", "MultiEdit"]) expect(at("--allowedTools").split(",")).not.toContain(t);
    expect(at("--resume")).toBe("sess_1");
    expect(args).not.toContain("--permission-mode");
    const plan = claudeArgs({ prompt: "hi", mode: "plan" }, { chat: { system: "", mcpConfigPath: "/x", permission: "plan" } }, null);
    expect(plan[plan.indexOf("--permission-mode") + 1]).toBe("plan");
  });

  it("writes the token to a private file, resumes the session, and removes the file after", async () => {
    const { host, written, execs, calls } = chatHost(() => ({ lines: answer("sess_1", "Next: ship it.") }));
    const events: string[] = [];
    const r = await runChatJob(job({ resume: "sess_1" }), { host, root: "/w", drivers: new DriverRegistry().register(claudeCodeDriver), emit: (e) => void events.push(e.type) });
    expect(r).toMatchObject({ ok: true, text: "Next: ship it.", sessionId: "sess_1" });
    expect(JSON.parse(written[0]).mcpServers.shipwith).toEqual({ type: "http", url: "https://app.shipwith.si/api/mcp", headers: { Authorization: "Bearer mcp1.secret.sig" } });
    expect(calls[0].join(" ")).not.toContain("mcp1.secret.sig");
    expect(calls[0][calls[0].indexOf("-p") + 1]).toBe("what's next?");
    expect(execs.at(-1)).toBe("rm -f '/w/chat/bot_1/.shipwith-mcp-job_abc123.json'");
    expect(events).toContain("message.updated");
  });

  it("starts a fresh, primed session when the old one can't be resumed", async () => {
    const { host, calls } = chatHost((args) => (args.includes("--resume") ? { lines: [], code: 1, stderr: "No conversation found with session ID: sess_gone" } : { lines: answer("sess_2", "Hello again.") }));
    const r = await runChatJob(job({ resume: "sess_gone" }), { host, root: "/w", drivers: new DriverRegistry().register(claudeCodeDriver), emit: () => {} });
    expect(r).toMatchObject({ ok: true, sessionId: "sess_2" });
    expect(calls).toHaveLength(2);
    expect(calls[1]).not.toContain("--resume");
    expect(calls[1][calls[1].indexOf("-p") + 1]).toMatch(/^Earlier in this conversation:\n\nUser: hi\n\nYou: hello\n\n---\n\nwhat's next\?$/);
  });

  it("refuses ids that could reach a shell or a path", async () => {
    const { host } = chatHost(() => ({ lines: [] }));
    const ctx = { host, root: "/w", drivers: new DriverRegistry().register(claudeCodeDriver), emit: () => {} };
    expect((await runChatJob(job({ botId: "../../etc" }), ctx)).ok).toBe(false);
    expect((await runChatJob(job({ resume: "x; rm -rf ~" }), ctx)).ok).toBe(false);
  });
});

describe("delegated run plan", () => {
  function io(outputs: Partial<Record<string, StepOutput>>, event: PlanIO["waitForEvent"]) {
    const steps: { name: string; input: StepInput }[] = [];
    const waits: string[] = [];
    const plan: PlanIO = {
      async step<T extends StepOutput>(name: string, input: StepInput) {
        steps.push({ name, input });
        return (outputs[name] ?? (input.kind === "gate" ? { proceed: true, reason: "" } : { status: "completed" })) as T;
      },
      async waitForEvent(name, ms) {
        waits.push(name);
        return event(name, ms);
      },
    };
    return { plan, steps, waits };
  }

  it("hands the turn to the agent, waits for it, then records it", async () => {
    const { plan, steps, waits } = io({ context: { compacted: false, delegate: true }, delegate: { jobId: "job_9", timeoutMs: 60_000 }, "delegate-end-job_9": { status: "completed" } }, async () => ({ done: true }));
    expect(await runPlan(plan, { maxIterations: 4 })).toEqual({ status: "completed" });
    expect(steps.map((s) => s.name)).toEqual(["gate", "context", "delegate", "delegate-end-job_9", "finish"]);
    expect(waits).toEqual(["turn-job_9"]);
    expect(steps[3].input).toEqual({ kind: "delegate", phase: "end", jobId: "job_9", timedOut: false });
  });

  it("fails the run with the reason when the agent can't be reached, and marks a timeout", async () => {
    const offline = io({ context: { compacted: false, delegate: true }, delegate: { jobId: null, error: "no runner" } }, async () => null);
    expect(await runPlan(offline.plan, { maxIterations: 4 })).toEqual({ status: "failed" });
    expect(offline.steps.at(-1)?.input).toEqual({ kind: "finish", status: "failed", error: "no runner" });
    expect(offline.waits).toEqual([]);

    const slow = io({ context: { compacted: false, delegate: true }, delegate: { jobId: "job_2" }, "delegate-end-job_2": { status: "failed", error: "took too long" } }, async () => null);
    expect(await runPlan(slow.plan, { maxIterations: 4 })).toEqual({ status: "failed" });
    expect(slow.steps.find((s) => s.name === "delegate-end-job_2")?.input).toMatchObject({ timedOut: true });
  });
});
