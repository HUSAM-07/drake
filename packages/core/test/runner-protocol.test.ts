import { describe, expect, it } from "vitest";
import { parseRunnerMessage, RUNNER_LIMITS, RUNNER_PROTOCOL } from "../src";

const hello = { type: "hello", protocol: RUNNER_PROTOCOL, name: "laptop", platform: "darwin", version: "0.3.0", drivers: [{ id: "claude-code", status: { installed: true, version: "2.1", signedIn: true, account: "me@x.com" } }], active: [] };

describe("runner protocol", () => {
  it("accepts well-formed messages", () => {
    expect(parseRunnerMessage(JSON.stringify(hello))).toMatchObject({ type: "hello", name: "laptop", active: [] });
    expect(parseRunnerMessage(JSON.stringify({ type: "heartbeat", active: ["job_01abcdef"] }))).toEqual({ type: "heartbeat", active: ["job_01abcdef"] });
    const result = { type: "result", jobId: "job_01abcdef", result: { ok: true, text: "done", sha: "a".repeat(40), sessionId: "3f2c1e9a-7b1d-4c3e-9f00-1a2b3c4d5e6f", changedFiles: 2 } };
    expect(parseRunnerMessage(JSON.stringify(result))).toMatchObject({ type: "result", result: { ok: true, sha: "a".repeat(40) } });
  });

  it("keeps v2 verify results (bounded, redacted); a malformed check list fails the result", () => {
    const res = (checks: unknown) => parseRunnerMessage(JSON.stringify({ type: "result", jobId: "job_01abcdef", result: { ok: true, checks, diffStat: " 2 files changed" } }));
    expect(res([{ name: "test", command: "pnpm test", exitCode: 1, durationMs: 900, tail: "FAIL\nAuthorization: Bearer sk-ant-api03-secretsecretsecret" }])).toMatchObject({ result: { ok: true, diffStat: " 2 files changed", checks: [{ name: "test", command: "pnpm test", exitCode: 1, durationMs: 900 }] } });
    expect(JSON.stringify(res([{ name: "t", command: "c", exitCode: 0, tail: "Bearer sk-ant-api03-secretsecretsecret" }]))).not.toContain("secretsecret");
    expect(res([{ name: "test", command: "pnpm test", exitCode: "1" }])).toBeNull();
    expect(res("all green")).toBeNull();
  });

  it("ignores the runner id a client claims", () => {
    const m = parseRunnerMessage(JSON.stringify({ ...hello, runnerId: "rnr_someone_else" }));
    expect(m && "runnerId" in m).toBe(false);
  });

  it("rejects malformed, oversized or dangerous values", () => {
    expect(parseRunnerMessage("not json")).toBeNull();
    expect(parseRunnerMessage(JSON.stringify({ type: "nope" }))).toBeNull();
    expect(parseRunnerMessage(JSON.stringify({ ...hello, drivers: [{ id: "rm -rf", status: {} }] }))).toBeNull();
    expect(parseRunnerMessage(JSON.stringify({ type: "result", jobId: "job_01abcdef", result: { ok: true, sha: "--upload-pack=evil" } }))).toBeNull();
    expect(parseRunnerMessage(JSON.stringify({ type: "result", jobId: "job_01abcdef", result: { ok: true, sessionId: "--resume=x; rm" } }))).toBeNull();
    expect(parseRunnerMessage(JSON.stringify({ type: "result", jobId: "../../etc", result: { ok: true } }))).toBeNull();
    expect(parseRunnerMessage(JSON.stringify({ type: "result", jobId: "job_01abcdef", result: { ok: true, artifactKey: "coding-artifacts/acct_other/../x" } }))).toBeNull();
    expect(parseRunnerMessage(JSON.stringify({ type: "result", jobId: "job_01abcdef", result: { ok: true, deploy: { status: "ready", url: "javascript:alert(1)" } } }))).toBeNull();
    const bigEvent = { type: "event", jobId: "job_01abcdef", event: { type: "output.delta", itemId: "x", delta: "y".repeat(RUNNER_LIMITS.event) } };
    expect(parseRunnerMessage(JSON.stringify(bigEvent))).toBeNull();
    expect(parseRunnerMessage("x".repeat(RUNNER_LIMITS.message + 1))).toBeNull();
    expect(parseRunnerMessage(JSON.stringify({ type: "heartbeat", active: Array.from({ length: RUNNER_LIMITS.active + 1 }, (_, i) => `job_0000000${i}`) }))).toBeNull();
  });
});
