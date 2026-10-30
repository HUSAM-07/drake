// A tee around any ProcessHost that writes the replay envelope: the spawn, every line the driver
// writes and every line it reads, in the order the driver sees them, and the exit code. Wrap the
// Node host and you have a recorder for a real CLI (scripts/record/*); wrap a scripted fake and you
// have a converter for the hand-kept fixtures (./convert.ts).
//
// Inbound lines are recorded when the driver reads them, not when the process prints them: a
// replay that emits each line just before the driver's next read is all a driver can tell apart.
// For the same reason a process's exit is recorded once the driver has read its stdout to the end
// (or awaits the exit), so it always follows the lines the driver saw.
import type { ProcessHandle, ProcessHost } from "../../src";
import { lineToFrame, replacePath, WORKSPACE, type ReplayFrame } from "./envelope";

export type ReplayMeta = Omit<Extract<ReplayFrame, { kind: "meta" }>, "kind">;

export interface RecordingHost extends ProcessHost {
  /** Every frame, meta first, once each spawned process has exited. */
  transcript(): Promise<ReplayFrame[]>;
}

export function recordingHost(inner: ProcessHost, meta: ReplayMeta): RecordingHost {
  const frames: ReplayFrame[] = [{ kind: "meta", ...meta }];
  /** Each process's "record my exit", for the ones the driver never drained or awaited. */
  const exits: (() => Promise<void>)[] = [];
  return {
    kind: inner.kind,
    exec: (command, opts) => inner.exec(command, opts),
    readFileBase64: (path) => inner.readFileBase64(path),
    async transcript() {
      await Promise.all(exits.map((recordExit) => recordExit()));
      return frames.slice();
    },
    async spawn(command, args, opts) {
      const portable = <T>(v: T) => replacePath(v, opts?.cwd ?? "", WORKSPACE);
      frames.push({ kind: "expect_spawn", command, args: portable(args) });
      const handle = await inner.spawn(command, args, opts);
      let exit: Promise<void> | null = null;
      const recordExit = () => (exit ??= handle.exited.then((code) => void frames.push({ kind: "exit", code })));
      exits.push(recordExit);
      const tee: ProcessHandle = {
        lines: {
          async *[Symbol.asyncIterator]() {
            for await (const line of handle.lines) {
              frames.push({ kind: "emit_inbound", frame: portable(lineToFrame(line)) });
              yield line;
            }
            await recordExit();
          },
        },
        async write(line) {
          frames.push({ kind: "expect_outbound", frame: portable(lineToFrame(line)) });
          await handle.write(line);
        },
        closeStdin: () => handle.closeStdin(),
        kill: () => handle.kill(),
        get exited() {
          return recordExit().then(() => handle.exited);
        },
        stderr: () => handle.stderr(),
      };
      return tee;
    },
  };
}
