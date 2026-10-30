// Converts the hand-kept Claude Code and Codex fixtures (test/adapters.test.ts) into replay
// transcripts: each one drives the real driver against a scripted process through the recording
// tee, so the outbound frames are what the driver really sends. The results are marked
// source: "converted" until recordings from the real CLIs replace them (scripts/record/*).
//
//   CONVERT_FIXTURES=1 pnpm --filter @shipwith/core exec vitest run test/replay
// writes them to test/fixtures/drivers/<scenario>/<driver>.ndjson; without it nothing is written.
import { Channel, claudeCodeDriver, codexDriver, collectTurn, type ProcessHandle, type ProcessHost } from "../../src";
import { serializeTranscript, type ReplayFrame } from "./envelope";
import { recordingHost, type ReplayMeta } from "./recorder";

/** A process whose stdout is scripted: `script` gets each stdin line and pushes replies. */
function scriptedHost(script: (out: Channel<string>, onWrite: (fn: (line: string) => void) => void) => void): ProcessHost {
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

/** Claude Code's stream-json for one turn (adapters.test.ts CLAUDE_TRANSCRIPT). */
export const CLAUDE_STREAM = [
  { type: "system", subtype: "init", session_id: "sess_1", model: "claude-opus-5-5", tools: ["Bash"] },
  { type: "assistant", message: { id: "msg_1", content: [{ type: "text", text: "Looking at the tests." }, { type: "tool_use", id: "tu_1", name: "Bash", input: { command: "npm test" } }] } },
  { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "tu_1", content: "3 passed", is_error: false }] } },
  { type: "assistant", message: { id: "msg_2", content: [{ type: "tool_use", id: "tu_2", name: "Edit", input: { file_path: "src/app.ts" } }, { type: "tool_use", id: "tu_3", name: "TodoWrite", input: { todos: [{ content: "Fix it", status: "completed" }] } }] } },
  { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "tu_2", content: [{ type: "text", text: "ok" }] }] } },
  { type: "result", subtype: "success", is_error: false, result: "Fixed the checkout bug.", session_id: "sess_1", total_cost_usd: 0.42, usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 1000, cache_creation_input_tokens: 10 } },
];

const claudeHost = () =>
  scriptedHost((out) => {
    for (const m of CLAUDE_STREAM) out.push(JSON.stringify(m));
    out.close();
  });

/** Codex app-server answering one turn (adapters.test.ts appServer), optionally asking approval. */
const codexHost = (askApproval: boolean) =>
  scriptedHost((out, onWrite) => {
    const send = (m: unknown) => out.push(JSON.stringify(m));
    const finish = () => {
      send({ method: "item/completed", params: { item: { type: "commandExecution", id: "c1", command: ["npm", "test"], status: "completed", aggregatedOutput: "ok" } } });
      send({ method: "item/completed", params: { item: { type: "agentMessage", id: "a1", text: "All green." } } });
      send({ method: "thread/tokenUsage/updated", params: { tokenUsage: { total: { inputTokens: 900, cachedInputTokens: 400, outputTokens: 80 } } } });
      send({ method: "turn/completed", params: { turn: { id: "turn_1", status: "completed" } } });
    };
    onWrite((line) => {
      const m = JSON.parse(line);
      if (m.method === "initialize") send({ id: m.id, result: { userAgent: "codex" } });
      if (m.method === "thread/start") send({ id: m.id, result: { thread: { id: "thr_1" } } });
      if (m.method === "turn/start") {
        send({ id: m.id, result: { turn: { id: "turn_1", status: "inProgress" } } });
        send({ method: "turn/started", params: { threadId: "thr_1", turn: { id: "turn_1" } } });
        send({ method: "item/started", params: { item: { type: "commandExecution", id: "c1", command: ["npm", "test"], status: "inProgress" } } });
        if (askApproval) send({ id: 99, method: "item/commandExecution/requestApproval", params: { itemId: "c1", command: "npm test" } });
        else finish();
      }
      if (m.id === 99 && m.result) finish();
    });
  });

const CWD = "/tmp/shipwith-convert/work";
const meta = (driver: string, protocol: string, scenario: string): ReplayMeta => ({ driver, protocol, version: "unknown", scenario, source: "converted" });

/** Every converted transcript, by its path under test/fixtures/drivers/. */
export async function convertLegacyFixtures(): Promise<Record<string, ReplayFrame[]>> {
  const out: Record<string, ReplayFrame[]> = {};

  let host = recordingHost(claudeHost(), meta("claude-code", "stream-json", "simple"));
  await collectTurn(claudeCodeDriver.openSession({ host, cwd: CWD }).runTurn({ prompt: "Fix the checkout bug", mode: "build" }));
  out["simple/claude-code.ndjson"] = await host.transcript();

  // A plan turn, then the build turn resuming its session.
  host = recordingHost(claudeHost(), meta("claude-code", "stream-json", "multi_turn"));
  const claude = claudeCodeDriver.openSession({ host, cwd: CWD });
  await collectTurn(claude.runTurn({ prompt: "spec it", mode: "plan" }));
  await collectTurn(claude.runTurn({ prompt: "build it", mode: "build" }));
  out["multi_turn/claude-code.ndjson"] = await host.transcript();

  for (const [scenario, ask] of [["simple", false], ["approval", true]] as const) {
    const h = recordingHost(codexHost(ask), meta("codex", "app-server", scenario));
    const codex = codexDriver.openSession({ host: h, cwd: CWD });
    await collectTurn(codex.runTurn({ prompt: "do it", mode: "build" }));
    await codex.close();
    out[`${scenario}/codex.ndjson`] = await h.transcript();
  }
  return out;
}

export async function writeConvertedFixtures(root: URL): Promise<string[]> {
  const { mkdir, writeFile } = await import("node:fs/promises");
  const written: string[] = [];
  for (const [path, frames] of Object.entries(await convertLegacyFixtures())) {
    const file = new URL(path, root);
    await mkdir(new URL(".", file), { recursive: true });
    await writeFile(file, serializeTranscript(frames));
    written.push(file.pathname);
  }
  return written;
}
