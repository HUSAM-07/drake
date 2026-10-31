// failoverLLM: a chat run's calls move to the next link of a role at a usage limit or sign-out,
// remap the conversation and cheap models onto the new link, stay there for the run, and report
// each move. Other failures are the run's own. Fake clients only (doubles at the vendor boundary).
import { describe, expect, it } from "vitest";
import { failoverLLM, LLMError, RoleRun, type ChatRequest, type ChatResult, type FailoverTarget, type LLM, type ModelSelection } from "../src";

const ok = (model: string): ChatResult => ({ content: `from ${model}`, toolCalls: [], finishReason: "stop", usage: { promptTokens: 1, completionTokens: 1, cachedTokens: 0, cost: 0 }, model });

/** A client that records its requests and fails the first `failures` calls with `err`. */
function client(err: Error | null = null, failures = Infinity): LLM & { seen: ChatRequest[] } {
  const seen: ChatRequest[] = [];
  let n = 0;
  return {
    seen,
    async chat(req) {
      seen.push(req);
      if (err && n++ < failures) throw err;
      return ok(req.model);
    },
  };
}

const own: ModelSelection = { connectionId: "con_own", model: "claude-opus-5-5" };
const backup: ModelSelection = { connectionId: "con_backup", model: "anthropic/claude-sonnet-5-5" };
const gone: ModelSelection = { connectionId: "con_gone", model: "x" };
const signedIn = { disabled: false, auth: "authenticated" as const, online: true };
const limit = new LLMError("Anthropic 429: rate limit exceeded, usage limit reached", 429, true, "120");

function setup(firstLlm: LLM, chain: ModelSelection[], targets: Record<string, LLM>) {
  const moves: { from: ModelSelection; to: ModelSelection | null; reason: string }[] = [];
  let roleRuns = 0;
  const first: FailoverTarget = { link: own, llm: firstLlm, fast: "claude-haiku-5-5" };
  const llm = failoverLLM({
    first,
    roleRun: async () => {
      roleRuns++;
      return new RoleRun([own, ...chain], { onUsageLimit: "failover", maxWaitMin: 60 }, { state: (id) => (id === gone.connectionId ? null : signedIn), cooldowns: [], now: () => 1_000 });
    },
    open: async (link) => (targets[link.connectionId] ? { link, llm: targets[link.connectionId], fast: "openai/gpt-5.6-luna" } : null),
    onFailover: (m) => moves.push({ from: m.from, to: m.to, reason: m.failure.reason }),
  });
  return { llm, moves, roleRuns: () => roleRuns };
}

describe("failoverLLM", () => {
  it("moves at a usage limit, maps both models onto the new link, and stays there", async () => {
    const mine = client(limit);
    const next = client();
    const { llm, moves, roleRuns } = setup(mine, [backup], { con_backup: next });
    const r = await llm.chat({ model: "claude-opus-5-5", messages: [] });
    expect(r.content).toBe("from anthropic/claude-sonnet-5-5");
    expect(moves).toEqual([{ from: own, to: backup, reason: "usage_limit" }]);
    await llm.chat({ model: "claude-haiku-5-5", messages: [] }); // a cheap call
    expect(next.seen.map((x) => x.model)).toEqual(["anthropic/claude-sonnet-5-5", "openai/gpt-5.6-luna"]);
    expect(mine.seen).toHaveLength(1);
    expect(roleRuns()).toBe(1);
  });

  it("never reads the role when nothing fails", async () => {
    const { llm, roleRuns } = setup(client(), [backup], {});
    expect((await llm.chat({ model: "claude-opus-5-5", messages: [] })).content).toBe("from claude-opus-5-5");
    expect(roleRuns()).toBe(0);
  });

  it("skips links it can't open, and reports the end of the chain", async () => {
    const signedOut = new LLMError("Anthropic 401: invalid x-api-key", 401, false);
    const { llm, moves } = setup(client(signedOut), [gone, backup], {});
    await expect(llm.chat({ model: "claude-opus-5-5", messages: [] })).rejects.toBe(signedOut);
    expect(moves).toEqual([{ from: own, to: null, reason: "unauthenticated" }]);
  });

  it("leaves other failures to the run", async () => {
    const bad = new LLMError("Anthropic 400: messages: field required", 400, false);
    const { llm, moves, roleRuns } = setup(client(bad), [backup], { con_backup: client() });
    await expect(llm.chat({ model: "claude-opus-5-5", messages: [] })).rejects.toBe(bad);
    expect(moves).toEqual([]);
    expect(roleRuns()).toBe(0);
  });
});
