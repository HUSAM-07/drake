// Records replay fixtures from the real agent CLIs on this machine (06-testing.md §2.1): the real
// driver talks to the real CLI through the recording tee, so the outbound frames are what the
// driver sends and the inbound ones are what the vendor's CLI answered. Needs the developer's own
// sign-in, never CI's, and spends a few cheap turns of their plan.
//
//   RECORD=acp:gemini,acp:grok,opencode pnpm --filter @shipwith/core exec vitest run test/replay/record.test.ts
//
// Recordings are scrubbed before they're written: the home directory, the hostname, the user name
// and per-install ids become placeholders, and every string passes through redact().
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, realpath, writeFile } from "node:fs/promises";
import { homedir, hostname, tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { collectTurn, defaultDrivers, redact, splitLines, type DriverId, type ProcessHandle, type ProcessHost, type TurnInput } from "../../src";
import { serializeTranscript, type ReplayFrame } from "./envelope";
import { recordingHost } from "./recorder";

/** The part of a Node child process we use (core builds without @types/node). */
interface Child {
  stdout: AsyncIterable<string> & { setEncoding(e: string): unknown };
  stderr: { setEncoding(e: string): { on(ev: "data", f: (d: string) => void): unknown } };
  stdin: { write(s: string, cb: (err?: Error | null) => void): unknown; end(): unknown };
  on(ev: "error", f: (err: Error) => void): unknown;
  on(ev: "close", f: (code: number | null) => void): unknown;
  kill(signal?: string): unknown;
}

/** A Node ProcessHost, like the runner's (apps/cli/src/runner.ts nodeHost), for recording. */
export function nodeHost(baseEnv: Record<string, string | undefined> = process.env): ProcessHost {
  return {
    kind: "node",
    async spawn(command, args, opts = {}): Promise<ProcessHandle> {
      const child = spawn(command, args, { cwd: opts.cwd, env: { ...baseEnv, ...opts.env }, stdio: ["pipe", "pipe", "pipe"] }) as unknown as Child;
      let stderr = "";
      child.stderr.setEncoding("utf8").on("data", (d: string) => (stderr = (stderr + d).slice(-8000)));
      child.stdout.setEncoding("utf8");
      const exited = new Promise<number>((resolve) => {
        child.on("error", (err) => {
          stderr += `\n${err.message}`;
          resolve(127);
        });
        child.on("close", (code) => resolve(code ?? 1));
      });
      return {
        lines: splitLines(child.stdout),
        write: (line) => new Promise((resolve, reject) => child.stdin.write(`${line}\n`, (err) => (err ? reject(err) : resolve()))),
        closeStdin: async () => void child.stdin.end(),
        kill: async () => void child.kill("SIGTERM"),
        exited,
        stderr: () => stderr,
      };
    },
    exec: () => Promise.reject(new Error("recordings never exec")),
    readFileBase64: () => Promise.reject(new Error("recordings never read files")),
  };
}

/** A throwaway git repo with one page in it: what every scenario works on. */
async function workspace(): Promise<string> {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "shipwith-record-")));
  await writeFile(join(dir, "index.html"), "<h1>Todo</h1>\n");
  await new Promise<void>((resolve) => (spawn("git", ["init", "-q"], { cwd: dir }) as unknown as Child).on("close", () => resolve()));
  return dir;
}

const PLACEHOLDERS: [string, string][] = [];
function placeholders(): [string, string][] {
  if (PLACEHOLDERS.length) return PLACEHOLDERS;
  const home = homedir();
  const user = userInfo().username;
  const host = hostname();
  PLACEHOLDERS.push([home, "<home>"], [host, "<hostname>"], [host.replace(/\.local$/, ""), "<hostname>"], [user, "<user>"]);
  return PLACEHOLDERS;
}

/** Every string in a frame scrubbed: placeholders for the machine, redact() for secrets, no install ids. */
function scrub(v: unknown): unknown {
  if (typeof v === "string") {
    let s = v;
    for (const [from, to] of placeholders()) s = s.split(from).join(to);
    return redact(s);
  }
  if (Array.isArray(v)) return v.map(scrub);
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [
        k,
        /^(agentId|agentInstanceId|installationId|userId|email)$/.test(k)
          ? `<${k}>`
          : // The developer's own skills, slash commands, MCP servers and their tools: their setup, not the protocol.
            /^(availableCommands|mcpServers|skills|tools)$/.test(k) && Array.isArray(x) && x.length
            ? []
            : scrub(x),
      ]),
    );
  return v;
}

export interface Recording {
  driver: DriverId;
  scenario: string;
  inputs: TurnInput[];
  /** Extra environment for the agent (unauthenticated: an empty HOME). */
  env?: (home: string) => Record<string, string>;
  model?: string;
}

/** The scenarios every installed agent can record for real. usage_limit can't be provoked on purpose. */
export const RECORDINGS = (driver: DriverId): Recording[] => [
  { driver, scenario: "simple", inputs: [{ prompt: "Read index.html and tell me its heading in one short sentence. Don't change any files.", mode: "build" }] },
  { driver, scenario: "approval", inputs: [{ prompt: "Create a file named notes.txt containing the single word hello. Then reply with: done", mode: "build" }] },
  { driver, scenario: "plan_mode", inputs: [{ prompt: "Create a file named plan.txt containing the word hi.", mode: "plan" }] },
  {
    driver,
    scenario: "multi_turn",
    inputs: [
      { prompt: "What is the heading in index.html? Answer in five words or fewer, and don't change any files.", mode: "plan" },
      { prompt: "Reply with just the word ok.", mode: "build" },
    ],
  },
  // An empty HOME: the agent finds no sign-in at all (we never call `authenticate`).
  { driver, scenario: "unauthenticated", inputs: [{ prompt: "Reply with just the word ok.", mode: "build" }], env: (home) => ({ HOME: home, XDG_CONFIG_HOME: join(home, ".config"), XDG_DATA_HOME: join(home, ".local/share") }) },
];

/** Runs one recording against the real CLI and returns its scrubbed transcript. */
export async function record(r: Recording, version: string): Promise<{ frames: ReplayFrame[]; statuses: string[] }> {
  const cwd = await workspace();
  const home = join(cwd, ".empty-home");
  await mkdir(home, { recursive: true });
  const driver = defaultDrivers().get(r.driver);
  const protocol = r.driver === "cursor" ? "stream-json" : "acp";
  const host = recordingHost(nodeHost(), { driver: r.driver, protocol, version, scenario: r.scenario, source: "recorded" });
  const session = driver.openSession({ host, cwd, model: r.model ?? null, approvals: "auto", env: r.env?.(home) });
  const statuses: string[] = [];
  for (const input of r.inputs) statuses.push((await collectTurn(session.runTurn(input))).status);
  await session.close();
  const frames = (await host.transcript()).filter((f) => !vendorNotification(f)).map((f) => scrub(f) as ReplayFrame);
  return { frames, statuses };
}

/**
 * An ACP extension notification (`_vendor/...`, no id). Drivers ignore them, and they carry the
 * developer's setup (MCP servers, plugin hooks, settings), so recordings leave them out.
 */
function vendorNotification(f: ReplayFrame): boolean {
  const m = f.kind === "emit_inbound" ? (f.frame as { id?: unknown; method?: unknown }) : null;
  return !!m && m.id === undefined && typeof m.method === "string" && m.method.startsWith("_");
}

export async function writeFixture(root: URL, scenario: string, driver: string, frames: ReplayFrame[]): Promise<string> {
  const file = new URL(`${scenario}/${fixtureName(driver)}.ndjson`, root);
  await mkdir(new URL(".", file), { recursive: true });
  await writeFile(file, serializeTranscript(frames));
  return file.pathname;
}

/** `acp:gemini` → `acp-gemini` (no colons in file names). */
export const fixtureName = (driver: string) => driver.replace(/:/g, "-");
