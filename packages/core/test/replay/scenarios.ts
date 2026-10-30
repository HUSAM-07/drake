// The contract scenarios convert.ts doesn't cover (usage_limit, unauthenticated, plan_mode, and
// Codex's multi_turn), made the same way: the real driver against a scripted process through the
// recording tee, so the outbound frames are what the driver really sends. The vendor messages are
// the ones each CLI is known to print; they're marked source "converted" until a recording from the
// real CLI (scripts/record/*, a developer's login) replaces them.
//
//   CONVERT_FIXTURES=1 pnpm --filter @shipwith/core exec vitest run test/contract
import { Channel, claudeCodeDriver, codexDriver, collectTurn, type ProcessHandle, type ProcessHost, type TurnInput } from "../../src";
import { serializeTranscript, type ReplayFrame } from "./envelope";
import { recordingHost, type ReplayMeta } from "./recorder";

function scripted(script: (out: Channel<string>, onWrite: (fn: (line: string) => void) => void) => void): ProcessHost {
  return {
    kind: "fake",
    async spawn() {
      const out = new Channel<string>();
      let writer: (line: string) => void = () => {};
      let exit!: (code: number) => void;
      const exited = new Promise<number>((r) => (exit = r));
      const handle: ProcessHandle = {
        lines: {
          async *[Symbol.asyncIterator]() {
            for await (const l of out) yield l;
            exit(0);
          },
        },
        write: async (line) => writer(line),
        closeStdin: async () => out.close(),
        kill: async () => out.close(),
        exited,
        stderr: () => "",
      };
      queueMicrotask(() => script(out, (fn) => (writer = fn)));
      return handle;
    },
    async exec() {
      return { stdout: "", stderr: "not scripted", exitCode: 127 };
    },
    async readFileBase64() {
      return "";
    },
  };
}

const CWD = "/tmp/shipwith-convert/work";
const meta = (driver: string, protocol: string, scenario: string): ReplayMeta => ({ driver, protocol, version: "unknown", scenario, source: "converted" });

/** Claude Code printing `lines` for one turn, then closing stdout. */
const claudeHost = (lines: unknown[]) =>
  scripted((out) => {
    for (const m of lines) out.push(JSON.stringify(m));
    out.close();
  });

const CLAUDE_INIT = { type: "system", subtype: "init", session_id: "sess_9", model: "claude-opus-5-5", tools: ["Read"] };
/** Claude Code's error result: is_error with the reason in `result` (the usage limit carries its reset epoch after a pipe). */
const claudeError = (text: string) => ({ type: "result", subtype: "success", is_error: true, result: text, session_id: "sess_9", total_cost_usd: 0, usage: { input_tokens: 0, output_tokens: 0 } });

/** Codex app-server: answers initialize, thread/start and each turn/start with `turn(n)`'s notifications. */
const codexHost = (turn: (n: number, send: (m: unknown) => void) => void) =>
  scripted((out, onWrite) => {
    const send = (m: unknown) => out.push(JSON.stringify(m));
    let n = 0;
    onWrite((line) => {
      const m = JSON.parse(line);
      if (m.method === "initialize") send({ id: m.id, result: { userAgent: "codex" } });
      if (m.method === "thread/start") send({ id: m.id, result: { thread: { id: "thr_9" } } });
      if (m.method === "turn/start") {
        const id = `turn_${++n}`;
        send({ id: m.id, result: { turn: { id, status: "inProgress" } } });
        send({ method: "turn/started", params: { threadId: "thr_9", turn: { id } } });
        turn(n, send);
      }
    });
  });

const codexDone = (n: number, text: string, send: (m: unknown) => void) => {
  send({ method: "item/completed", params: { item: { type: "agentMessage", id: `a${n}`, text } } });
  send({ method: "turn/completed", params: { turn: { id: `turn_${n}`, status: "completed" } } });
};
const codexFailed = (n: number, message: string, info: string) => (_: number, send: (m: unknown) => void) =>
  send({ method: "turn/completed", params: { turn: { id: `turn_${n}`, status: "failed", error: { message, codexErrorInfo: info } } } });

async function claude(scenario: string, lines: unknown[], input: TurnInput): Promise<ReplayFrame[]> {
  const host = recordingHost(claudeHost(lines), meta("claude-code", "stream-json", scenario));
  await collectTurn(claudeCodeDriver.openSession({ host, cwd: CWD }).runTurn(input));
  return host.transcript();
}

async function codex(scenario: string, turn: (n: number, send: (m: unknown) => void) => void, inputs: TurnInput[]): Promise<ReplayFrame[]> {
  const host = recordingHost(codexHost(turn), meta("codex", "app-server", scenario));
  const s = codexDriver.openSession({ host, cwd: CWD });
  for (const input of inputs) await collectTurn(s.runTurn(input));
  await s.close();
  return host.transcript();
}

/** Every scenario transcript, by its path under test/fixtures/drivers/. */
export async function scenarioFixtures(): Promise<Record<string, ReplayFrame[]>> {
  const build: TurnInput = { prompt: "build it", mode: "build" };
  return {
    "usage_limit/claude-code.ndjson": await claude("usage_limit", [CLAUDE_INIT, claudeError("Claude AI usage limit reached|1893456000")], build),
    "unauthenticated/claude-code.ndjson": await claude("unauthenticated", [CLAUDE_INIT, claudeError("Invalid API key · Please run /login (got sk-ant-api03-Zx9bQ2mVt7Lr4Kp8)")], build),
    "plan_mode/claude-code.ndjson": await claude(
      "plan_mode",
      [CLAUDE_INIT, { type: "assistant", message: { id: "msg_9", content: [{ type: "text", text: "# Spec\nAdd a toggle." }] } }, { type: "result", subtype: "success", is_error: false, result: "# Spec\nAdd a toggle.", session_id: "sess_9", total_cost_usd: 0.01, usage: { input_tokens: 10, output_tokens: 5 } }],
      { prompt: "spec it", mode: "plan" },
    ),
    "usage_limit/codex.ndjson": await codex("usage_limit", codexFailed(1, "You've hit your usage limit. Try again in 2 hours 5 minutes.", "usageLimitExceeded"), [build]),
    "unauthenticated/codex.ndjson": await codex("unauthenticated", codexFailed(1, "unauthorized: Incorrect API key provided: sk-proj-Qm3vX8tLr2Kp9Wd4", "unauthorized"), [build]),
    "plan_mode/codex.ndjson": await codex("plan_mode", (n, send) => codexDone(n, "# Spec\nAdd a toggle.", send), [{ prompt: "spec it", mode: "plan" }]),
    "multi_turn/codex.ndjson": await codex("multi_turn", (n, send) => codexDone(n, n === 1 ? "# Spec" : "Built it.", send), [{ prompt: "spec it", mode: "plan" }, build]),
  };
}

export async function writeScenarioFixtures(root: URL): Promise<string[]> {
  const { mkdir, writeFile } = await import("node:fs/promises");
  const written: string[] = [];
  for (const [path, frames] of Object.entries(await scenarioFixtures())) {
    const file = new URL(path, root);
    await mkdir(new URL(".", file), { recursive: true });
    await writeFile(file, serializeTranscript(frames));
    written.push(file.pathname);
  }
  return written;
}
