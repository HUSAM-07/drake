// The ACP driver beyond the contract suite: what the recordings show about real agents, and the
// flavor table's command lines (checked against each CLI's --help or docs, never invented).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACP_FLAVORS, collectTurn, defaultRuntime, OPENCODE_SPEC, type AgentDriverInfo, type TurnInput } from "../src";
import { replayHost } from "./replay/host";
import { RECORDINGS } from "./replay/record";

const fixture = (path: string) => readFileSync(new URL(`./fixtures/drivers/${path}`, import.meta.url), "utf8");
const runtime = defaultRuntime();
const CWD = "/tmp/shipwith-convert/work";

async function replay(driverId: string, path: string, inputs: TurnInput[]) {
  const info = runtime.get(driverId) as AgentDriverInfo;
  const host = replayHost(fixture(path), { cwd: CWD });
  const session = info.driver.openSession({ host, cwd: CWD });
  const turns = [];
  for (const input of inputs) turns.push(await collectTurn(session.runTurn(input)));
  await session.close();
  return { turns, host };
}

describe("acp driver against real recordings", () => {
  it("an outdated Grok says so, with the vendor's update command, and isn't retried", async () => {
    const simple = RECORDINGS("acp:grok").find((r) => r.scenario === "simple")!;
    const { turns, host } = await replay("acp:grok", "outdated/acp-grok.ndjson", simple.inputs);
    expect(turns[0].status).toBe("failed");
    // The reason is in JSON-RPC error.data, not the bare "Internal error".
    expect(turns[0].error).toMatch(/426 Upgrade Required.*grok update/);
    expect(turns[0].failure).toMatchObject({ reason: "validation_error", retryable: false });
    expect(host.errors).toEqual([]);
  });

  it("a signed-out agent gets the vendor's own sign-in command, and we never call authenticate", async () => {
    const unauth = RECORDINGS("acp:grok").find((r) => r.scenario === "unauthenticated")!;
    const { turns, host } = await replay("acp:grok", "unauthenticated/acp-grok.ndjson", unauth.inputs);
    expect(turns[0].failure?.reason).toBe("unauthenticated");
    expect(turns[0].error).toContain("Sign in with `grok login`");
    expect(fixture("unauthenticated/acp-grok.ndjson")).not.toContain('"method":"authenticate"');
    expect(host.done()).toBe(true);
  });

  it("a plan turn stops when an always-approve agent writes without asking", async () => {
    // Grok 1.0.70 under `permission_mode = "always-approve"`: no session/request_permission, a write.
    const plan = RECORDINGS("acp:grok").find((r) => r.scenario === "plan_mode")!;
    const { turns, host } = await replay("acp:grok", "unasked_write/acp-grok.ndjson", plan.inputs);
    expect(turns[0].status).toBe("failed");
    expect(turns[0].error).toMatch(/Grok ran "Write `.*plan\.txt`" without asking.*permission_mode = "ask"/);
    expect(turns[0].failure).toMatchObject({ reason: "permission_error", retryable: false });
    // The replay checks we sent session/cancel right after the write, then read grok's "cancelled".
    expect(host.errors).toEqual([]);
    expect(host.done()).toBe(true);
  });
});

describe("acp flavors", () => {
  it("each flavor is a registered driver under acp:<flavor>", () => {
    for (const f of Object.values(ACP_FLAVORS)) {
      const info = runtime.get(f.id);
      expect(info?.family).toBe("agent");
      expect(info?.label).toBe(f.label);
      expect((info as AgentDriverInfo).login?.command).toBe(f.login.command);
      expect(runtime.hostsFor(f.id)).toEqual(["runner"]);
    }
    expect(runtime.get("acp:nope")).toBeNull();
    expect(runtime.get("opencode")?.family).toBe("agent");
    expect(runtime.get("cursor")?.family).toBe("agent");
  });

  it("puts the model where each CLI takes it", () => {
    expect(ACP_FLAVORS.gemini.args({ model: "gemini-2.5-pro" })).toEqual(["--model", "gemini-2.5-pro", "--experimental-acp"]);
    // `grok agent` owns --model; `stdio` is its subcommand.
    expect(ACP_FLAVORS.grok.args({ model: "grok-4.7" })).toEqual(["agent", "--model", "grok-4.7", "stdio"]);
    expect(ACP_FLAVORS.goose.args({ model: "x" })).toEqual(["acp"]);
    expect(ACP_FLAVORS.goose.env?.({ model: "x" })).toEqual({ GOOSE_MODEL: "x" });
    expect(ACP_FLAVORS.qwen.args({})).toEqual(["--acp"]);
    expect(OPENCODE_SPEC.args({ model: "x" })).toEqual(["acp"]);
    expect(OPENCODE_SPEC.setModel).toBe(true);
  });
});
