// The replay transcript envelope (docs/plans/next-phase/06-testing.md §2.1, after T3's
// packages/provider-testing/src/replayTranscript.ts): one NDJSON line per frame, in the order the
// driver saw them. A reader (P1's replayHost) checks every expect_* against what the driver does and
// plays every emit_* back. Paths under the session's cwd are stored as WORKSPACE and materialised
// per run, so a transcript doesn't depend on the machine it was recorded on.

export const WORKSPACE = "<workspace>";

export type ReplayFrame =
  | {
      kind: "meta";
      driver: string;
      /** The wire protocol: "stream-json" (Claude Code), "app-server" (Codex), "acp"… */
      protocol: string;
      /** The CLI version recorded against ("unknown" for converted fixtures). */
      version: string;
      scenario: string;
      /** "recorded" from a real CLI; "converted" from a hand-kept fixture until one replaces it. */
      source: "recorded" | "converted";
    }
  /** The driver starts a process. `args` must appear in this order (a reader may allow extras). */
  | { kind: "expect_spawn"; command: string; args: string[] }
  /** A line the driver writes to stdin: parsed JSON, or the raw string when it isn't JSON. */
  | { kind: "expect_outbound"; frame: unknown }
  /** A line the process writes to stdout, played back `afterMs` after the previous frame (default 0). */
  | { kind: "emit_inbound"; frame: unknown; afterMs?: number }
  | { kind: "exit"; code: number };

export type ReplayKind = ReplayFrame["kind"];
const KINDS: ReplayKind[] = ["meta", "expect_spawn", "expect_outbound", "emit_inbound", "exit"];

export class TranscriptError extends Error {}

function check(f: unknown, line: number): ReplayFrame {
  const fail = (why: string): never => {
    throw new TranscriptError(`line ${line}: ${why}`);
  };
  if (!f || typeof f !== "object" || Array.isArray(f)) fail("not an object");
  const o = f as Record<string, unknown>;
  if (!KINDS.includes(o.kind as ReplayKind)) fail(`unknown kind ${JSON.stringify(o.kind)}`);
  switch (o.kind) {
    case "meta":
      for (const k of ["driver", "protocol", "version", "scenario"]) if (typeof o[k] !== "string" || !o[k]) fail(`meta.${k} must be a non-empty string`);
      if (o.source !== "recorded" && o.source !== "converted") fail(`meta.source must be "recorded" or "converted"`);
      break;
    case "expect_spawn":
      if (typeof o.command !== "string" || !Array.isArray(o.args) || !o.args.every((a) => typeof a === "string")) fail("expect_spawn needs command and string args");
      break;
    case "expect_outbound":
    case "emit_inbound":
      if (!("frame" in o)) fail(`${o.kind} needs a frame`);
      if (o.kind === "emit_inbound" && o.afterMs !== undefined && !(typeof o.afterMs === "number" && o.afterMs >= 0)) fail("afterMs must be a number >= 0");
      break;
    case "exit":
      if (!Number.isInteger(o.code)) fail("exit.code must be an integer");
  }
  return o as ReplayFrame;
}

/**
 * Frames from NDJSON, validated: the first is the only meta, and every process frame sits between
 * its expect_spawn and its exit.
 */
export function parseTranscript(ndjson: string): ReplayFrame[] {
  const frames: ReplayFrame[] = [];
  let open = false;
  ndjson.split("\n").forEach((text, i) => {
    if (!text.trim()) return;
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new TranscriptError(`line ${i + 1}: not JSON`);
    }
    const f = check(raw, i + 1);
    if ((f.kind === "meta") !== (frames.length === 0)) throw new TranscriptError(`line ${i + 1}: meta must be the first frame, and only the first`);
    if (f.kind === "expect_spawn" && open) throw new TranscriptError(`line ${i + 1}: spawn before the previous process exited`);
    if ((f.kind === "expect_outbound" || f.kind === "emit_inbound" || f.kind === "exit") && !open) throw new TranscriptError(`line ${i + 1}: ${f.kind} outside a process`);
    if (f.kind === "expect_spawn") open = true;
    if (f.kind === "exit") open = false;
    frames.push(f);
  });
  if (!frames.length) throw new TranscriptError("empty transcript");
  if (open) throw new TranscriptError("the last process never exits");
  return frames;
}

export const serializeTranscript = (frames: ReplayFrame[]): string => frames.map((f) => JSON.stringify(f)).join("\n") + "\n";

/** Deep-replaces `from` with `to` in every string of a frame (WORKSPACE ⇄ a real cwd). */
export function replacePath<T>(value: T, from: string, to: string): T {
  if (!from) return value;
  if (typeof value === "string") return value.split(from).join(to) as T;
  if (Array.isArray(value)) return value.map((v) => replacePath(v, from, to)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, replacePath(v, from, to)])) as T;
  return value;
}

/** A line as written on the wire, back to a frame value: JSON when it parses, else the raw string. */
export function lineToFrame(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return line;
  }
}
