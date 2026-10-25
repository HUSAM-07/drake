// ProcessHost: where an agent's processes run. Coding agents (Claude Code, Codex, our build and
// git steps) all talk to a host through this one interface, so the same driver code runs on the
// user's own machine (the shipwith CLI runner, Node child_process) and in their cloud Computer
// (a Cloudflare Container, exec with piped stdio). Tests use a scripted fake.
import type { ExecResult } from "../harness/tools";

export type ProcessHostKind = "node" | "container" | "fake";

export interface SpawnOptions {
  cwd?: string;
  env?: Record<string, string>;
}

export interface ProcessHandle {
  /** stdout, one line at a time (without the newline). Ends when the process closes stdout. */
  lines: AsyncIterable<string>;
  /** Writes one line (a newline is appended) to stdin. */
  write(line: string): Promise<void>;
  closeStdin(): Promise<void>;
  kill(): Promise<void>;
  /** Resolves with the exit code once the process has exited. */
  exited: Promise<number>;
  /** What the process wrote to stderr (kept to the last few KB). */
  stderr(): string;
}

export interface ProcessHost {
  kind: ProcessHostKind;
  spawn(command: string, args: string[], opts?: SpawnOptions): Promise<ProcessHandle>;
  /** A shell command (bash -lc), buffered. */
  exec(command: string, opts?: { cwd?: string; env?: Record<string, string>; timeoutMs?: number }): Promise<ExecResult>;
  /** A file's bytes, base64 encoded (for build artifacts, which can be binary). */
  readFileBase64(path: string): Promise<string>;
}

/** Splits a stream of text chunks into lines. */
export async function* splitLines(chunks: AsyncIterable<string>): AsyncIterable<string> {
  let buf = "";
  for await (const chunk of chunks) {
    buf += chunk;
    let nl = buf.indexOf("\n");
    while (nl >= 0) {
      const line = buf.slice(0, nl).replace(/\r$/, "");
      buf = buf.slice(nl + 1);
      if (line) yield line;
      nl = buf.indexOf("\n");
    }
  }
  if (buf.trim()) yield buf;
}

/** Single-quotes a value for bash. */
export const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/**
 * A push-based async queue: producers push, one consumer iterates. Drivers use it to turn a
 * process's output (and their own synthesised events) into the AsyncIterable a turn returns.
 */
export class Channel<T> implements AsyncIterable<T> {
  private items: T[] = [];
  private waiting: ((r: IteratorResult<T>) => void) | null = null;
  private closed = false;

  push(item: T): void {
    if (this.closed) return;
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = null;
      w({ value: item, done: false });
    } else this.items.push(item);
  }

  close(): void {
    this.closed = true;
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = null;
      w({ value: undefined as never, done: true });
    }
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: () => {
        const item = this.items.shift();
        if (item !== undefined) return Promise.resolve({ value: item, done: false });
        if (this.closed) return Promise.resolve({ value: undefined as never, done: true });
        return new Promise((resolve) => (this.waiting = resolve));
      },
    };
  }
}
