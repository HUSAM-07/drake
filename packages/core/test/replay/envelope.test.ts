import { describe, expect, it } from "vitest";
import { convertLegacyFixtures, CLAUDE_STREAM, writeConvertedFixtures } from "./convert";
import { parseTranscript, replacePath, serializeTranscript, TranscriptError, WORKSPACE, type ReplayFrame } from "./envelope";

const kinds = (frames: ReplayFrame[]) => frames.map((f) => f.kind);
const outbound = (frames: ReplayFrame[]) => frames.flatMap((f) => (f.kind === "expect_outbound" ? [f.frame as { method?: string; id?: number }] : []));

describe("envelope", () => {
  const ok = [
    { kind: "meta", driver: "codex", protocol: "app-server", version: "0.98.0", scenario: "simple", source: "recorded" },
    { kind: "expect_spawn", command: "codex", args: ["app-server"] },
    { kind: "expect_outbound", frame: { method: "initialize", params: { clientInfo: { name: "shipwith" } } } },
    { kind: "emit_inbound", frame: { id: 1, result: { userAgent: "codex/0.98.0" } }, afterMs: 0 },
    { kind: "exit", code: 0 },
  ];
  const ndjson = (frames: unknown[]) => frames.map((f) => JSON.stringify(f)).join("\n");

  it("round-trips through NDJSON", () => {
    const frames = parseTranscript(ndjson(ok));
    expect(parseTranscript(serializeTranscript(frames))).toEqual(frames);
    expect(serializeTranscript(frames).split("\n")).toHaveLength(ok.length + 1);
  });

  it.each([
    ["no meta", ok.slice(1), /meta must be the first/],
    ["two metas", [ok[0], ...ok], /meta must be the first/],
    ["a frame outside a process", [ok[0], ok[2]], /outside a process/],
    ["a process that never exits", ok.slice(0, 4), /never exits/],
    ["two spawns at once", [ok[0], ok[1], ok[1]], /before the previous process exited/],
    ["an unknown kind", [ok[0], { kind: "emit_stderr" }], /unknown kind/],
    ["a meta without a source", [{ ...ok[0], source: undefined }], /meta.source/],
    ["a negative delay", [ok[0], ok[1], { ...ok[3], afterMs: -5 }, ok[4]], /afterMs/],
  ])("rejects %s", (_name, frames, why) => {
    expect(() => parseTranscript(ndjson(frames))).toThrow(TranscriptError);
    expect(() => parseTranscript(ndjson(frames))).toThrow(why);
  });

  it("rejects a line that isn't JSON, and an empty transcript", () => {
    expect(() => parseTranscript(`${JSON.stringify(ok[0])}\n{oops`)).toThrow(/line 2: not JSON/);
    expect(() => parseTranscript("\n")).toThrow(/empty/);
  });

  it("swaps the workspace placeholder in nested frames", () => {
    const f = { cwd: "/w/x", args: ["--add-dir", "/w/x/src"], n: 3 };
    expect(replacePath(f, "/w/x", WORKSPACE)).toEqual({ cwd: WORKSPACE, args: ["--add-dir", `${WORKSPACE}/src`], n: 3 });
    expect(replacePath(replacePath(f, "/w/x", WORKSPACE), WORKSPACE, "/run/7")).toEqual({ cwd: "/run/7", args: ["--add-dir", "/run/7/src"], n: 3 });
  });
});

describe("converted legacy fixtures", async () => {
  const converted = await convertLegacyFixtures();

  it("every transcript is a valid envelope with no machine paths in it", () => {
    expect(Object.keys(converted).sort()).toEqual(["approval/codex.ndjson", "multi_turn/claude-code.ndjson", "simple/claude-code.ndjson", "simple/codex.ndjson"]);
    for (const frames of Object.values(converted)) {
      const text = serializeTranscript(frames);
      expect(parseTranscript(text)).toEqual(frames);
      expect(text).not.toContain("/tmp/shipwith-convert");
      expect(frames[0]).toMatchObject({ kind: "meta", source: "converted", version: "unknown" });
    }
  });

  it("claude-code: one spawn with the driver's real flags, the stream played back, a clean exit", () => {
    const frames = converted["simple/claude-code.ndjson"];
    expect(kinds(frames)).toEqual(["meta", "expect_spawn", ...CLAUDE_STREAM.map(() => "emit_inbound"), "exit"]);
    const spawn = frames[1] as Extract<ReplayFrame, { kind: "expect_spawn" }>;
    expect(spawn.command).toBe("claude");
    expect(spawn.args).toEqual(expect.arrayContaining(["-p", "Fix the checkout bug", "--output-format", "stream-json"]));
    expect(frames.filter((f) => f.kind === "emit_inbound").map((f) => (f as { frame: unknown }).frame)).toEqual(CLAUDE_STREAM);
  });

  it("claude-code multi_turn: the second spawn resumes the first turn's session", () => {
    const spawns = converted["multi_turn/claude-code.ndjson"].filter((f) => f.kind === "expect_spawn") as Extract<ReplayFrame, { kind: "expect_spawn" }>[];
    expect(spawns).toHaveLength(2);
    expect(spawns[0].args).toEqual(expect.arrayContaining(["--permission-mode", "plan"]));
    expect(spawns[1].args).toEqual(expect.arrayContaining(["--permission-mode", "acceptEdits", "--resume", "sess_1"]));
  });

  it("codex: every request precedes its reply, and the approval is answered", () => {
    const simple = converted["simple/codex.ndjson"];
    expect(outbound(simple).map((m) => m.method)).toEqual(["initialize", "initialized", "thread/start", "turn/start"]);
    const at = (pred: (f: ReplayFrame) => boolean) => simple.findIndex(pred);
    expect(at((f) => f.kind === "expect_outbound" && (f.frame as { method?: string }).method === "thread/start")).toBeLessThan(at((f) => f.kind === "emit_inbound" && JSON.stringify(f.frame).includes("thr_1")));
    expect(outbound(converted["approval/codex.ndjson"]).at(-1)).toEqual({ id: 99, result: { decision: "accept" } });
    expect(kinds(simple).at(-1)).toBe("exit");
  });

  it.runIf(process.env.CONVERT_FIXTURES === "1")("writes test/fixtures/drivers/ when asked", async () => {
    const written = await writeConvertedFixtures(new URL("../fixtures/drivers/", import.meta.url));
    expect(written).toHaveLength(4);
  });
});
