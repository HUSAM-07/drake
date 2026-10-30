// The replay reader: a ProcessHost that plays a transcript back to a real driver. Every spawn and
// every line the driver writes is checked against the transcript's expect_* frames; every
// emit_inbound is fed to the driver as stdout. A mismatch fails the test with the frame it expected,
// so a replay proves what we send, not only that we parse replies.
//
// How a process ends depends on its protocol: a one-shot CLI (Claude Code's stream-json) closes
// stdout on its own; a long-lived server (Codex's app-server) only exits when the driver closes it.
import { isDeepStrictEqual } from "node:util";
import type { ProcessHandle, ProcessHost } from "../../src";
import { parseTranscript, replacePath, WORKSPACE, type ReplayFrame } from "./envelope";

export interface ReplayHost extends ProcessHost {
  /** Every exec the driver ran (a probe must only read). */
  execs: string[];
  /** Mismatches between what the driver did and what the transcript expected. */
  errors: string[];
  /** True once every frame was used. */
  done(): boolean;
}

export interface ReplayOptions {
  /** The session's cwd, put where the transcript says WORKSPACE. */
  cwd?: string;
  /** How processes end: "eof" (stdout closes after the last line) or "kill" (when the driver closes it). Default by protocol. */
  exitOn?: "eof" | "kill";
  /** exec answers, by command prefix; anything else fails with 127 (and is still recorded). */
  execs?: Record<string, { stdout: string; exitCode?: number }>;
}

const LONG_LIVED = new Set(["app-server", "acp", "opencode-serve"]);

/** True when `actual` contains `expected` in order (a reader may allow extra flags). */
const inOrder = (actual: string[], expected: string[]) => {
  let i = 0;
  for (const a of actual) if (a === expected[i]) i++;
  return i === expected.length;
};

export function replayHost(source: string | ReplayFrame[], opts: ReplayOptions = {}): ReplayHost {
  const all = typeof source === "string" ? parseTranscript(source) : source;
  const meta = all[0].kind === "meta" ? all[0] : null;
  const frames = opts.cwd ? replacePath(all.slice(1), WORKSPACE, opts.cwd) : all.slice(1);
  const exitOn = opts.exitOn ?? (meta && LONG_LIVED.has(meta.protocol) ? "kill" : "eof");
  let at = 0;
  const errors: string[] = [];
  const execs: string[] = [];
  const fail = (msg: string) => {
    errors.push(msg);
    throw new Error(`replay: ${msg}`);
  };

  return {
    kind: "fake",
    execs,
    errors,
    done: () => at >= frames.length,
    async spawn(command, args) {
      const f = frames[at];
      if (!f || f.kind !== "expect_spawn") fail(`unexpected spawn of ${command} (expected ${f ? f.kind : "nothing"})`);
      const want = f as Extract<ReplayFrame, { kind: "expect_spawn" }>;
      if (want.command !== command || !inOrder(args, want.args)) fail(`spawn ${command} ${JSON.stringify(args)} doesn't match ${want.command} ${JSON.stringify(want.args)}`);
      at++;
      const pending: string[] = [];
      let waiting: ((line: string | null) => void) | null = null;
      let closed = false;
      let killed: () => void = () => {};
      const killedP = new Promise<void>((r) => (killed = r));
      let exitCode = 0;
      let resolveExit!: (n: number) => void;
      const exited = new Promise<number>((r) => (resolveExit = r));
      const nextWrite = () =>
        new Promise<string | null>((resolve) => {
          if (pending.length) return resolve(pending.shift()!);
          if (closed) return resolve(null);
          waiting = resolve;
        });
      const close = () => {
        closed = true;
        waiting?.(null);
        waiting = null;
        killed();
      };
      const handle: ProcessHandle = {
        lines: {
          async *[Symbol.asyncIterator]() {
            while (at < frames.length) {
              const f = frames[at];
              if (f.kind === "emit_inbound") {
                at++;
                if (f.afterMs) await new Promise((r) => setTimeout(r, f.afterMs));
                if (closed) break;
                yield typeof f.frame === "string" ? f.frame : JSON.stringify(f.frame);
              } else if (f.kind === "expect_outbound") {
                const line = await nextWrite();
                if (line === null) break; // killed while the transcript still expected input
                let got: unknown = line;
                try {
                  got = JSON.parse(line);
                } catch {}
                if (!isDeepStrictEqual(got, f.frame)) fail(`wrote ${line}, expected ${JSON.stringify(f.frame)}`);
                at++;
              } else if (f.kind === "exit") {
                exitCode = f.code;
                if (exitOn === "kill" && !closed) await killedP;
                at++;
                break;
              } else break; // the next process's spawn
            }
            resolveExit(exitCode);
          },
        },
        write: async (line) => {
          if (closed) return;
          if (waiting) {
            const w = waiting;
            waiting = null;
            w(line);
          } else pending.push(line);
        },
        closeStdin: async () => close(),
        kill: async () => close(),
        exited,
        stderr: () => "",
      };
      return handle;
    },
    async exec(command) {
      execs.push(command);
      const hit = Object.entries(opts.execs ?? {}).find(([k]) => command.startsWith(k));
      return hit ? { stdout: hit[1].stdout, stderr: "", exitCode: hit[1].exitCode ?? 0 } : { stdout: "", stderr: "not scripted", exitCode: 127 };
    },
    async readFileBase64() {
      return "";
    },
  };
}
