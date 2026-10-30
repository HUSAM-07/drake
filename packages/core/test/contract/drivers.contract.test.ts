// The driver contract (docs/plans/next-phase/06-testing.md §2): the same scenarios against every
// registered driver. Agent drivers replay their transcripts (test/fixtures/drivers/) through the
// real driver; the shipwith harness and the api drivers run against a model or an HTTP API faked at
// the network boundary. A capability declared on that fails here is a bug in the driver.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  collectTurn,
  createApiLLM,
  defaultRuntime,
  FLAVOR_IDS,
  LLMError,
  makeShipwithDriver,
  collectStream,
  type AgentDriverInfo,
  type AgentEvent,
  type ApiDriverInfo,
  type ApiLlmSpec,
  type ChatRequest,
  type ChatResult,
  type LLM,
  type ProcessHost,
  type TurnInput,
} from "../../src";
import { replayHost } from "../replay/host";
import { writeScenarioFixtures } from "../replay/scenarios";

const ROOT = new URL("../fixtures/drivers/", import.meta.url);
const fixturePath = (scenario: string, driver: string) => new URL(`${scenario}/${driver}.ndjson`, ROOT);
const fixture = (scenario: string, driver: string) => readFileSync(fixturePath(scenario, driver), "utf8");
const has = (scenario: string, driver: string) => existsSync(fixturePath(scenario, driver));

const registry = defaultRuntime();
const agents = registry.list().filter((d): d is AgentDriverInfo => d.family === "agent");
const apis = registry.list().filter((d): d is ApiDriverInfo => d.family === "api");
const BUILD: TurnInput = { prompt: "build it", mode: "build" };
const CWD = "/tmp/shipwith-convert/work";

/** Runs one or more turns of a driver against a host and returns each turn's events and result. */
async function run(info: AgentDriverInfo, host: ProcessHost, inputs: TurnInput[], llm?: () => LLM) {
  const driver = llm ? makeShipwithDriver(llm) : info.driver;
  const session = driver.openSession({ host, cwd: CWD, llm: llm ? { apiKey: "k", baseUrl: "https://x", model: "m" } : null });
  const turns: { events: AgentEvent[]; turn: Awaited<ReturnType<typeof collectTurn>> }[] = [];
  for (const input of inputs) {
    const events: AgentEvent[] = [];
    const turn = await collectTurn(session.runTurn(input), (e) => void events.push(e));
    turns.push({ events, turn });
  }
  await session.close();
  return turns;
}

// ---------------------------------------------------------------- the shipwith harness's boundary

/** A model that plays back replies (or throws), recording what it was sent. */
function model(replies: (Partial<ChatResult> | Error)[]): () => LLM {
  return () => ({
    async chat(_req: ChatRequest): Promise<ChatResult> {
      const r = replies.shift() ?? { content: "done" };
      if (r instanceof Error) throw r;
      return { content: r.content ?? "", toolCalls: r.toolCalls ?? [], finishReason: "stop", model: "m", usage: { promptTokens: 10, completionTokens: 2, cachedTokens: 0, cost: 0 } };
    },
  });
}

/** A host for the harness's tools: reads answer, writes are recorded (and refused in plan mode by the driver). */
function toolHost(): ProcessHost & { execs: string[] } {
  const execs: string[] = [];
  return {
    kind: "fake",
    execs,
    spawn: () => Promise.reject(new Error("the harness never spawns")),
    async exec(command) {
      execs.push(command);
      return { stdout: command.startsWith("head") ? "<h1>Todo</h1>\n" : "", stderr: "", exitCode: 0 };
    },
    readFileBase64: async () => "",
  };
}
const call = (id: string, name: string, args: unknown) => ({ id, type: "function" as const, function: { name, arguments: JSON.stringify(args) } });

/** Each agent driver's scenarios as host + inputs (+ a model for the harness). */
function scenario(info: AgentDriverInfo, name: "simple" | "multi_turn" | "usage_limit" | "unauthenticated" | "plan_mode"): { host: ProcessHost & { execs: string[] }; inputs: TurnInput[]; llm?: () => LLM } {
  if (info.id === "shipwith") {
    const inputs = name === "multi_turn" ? [{ prompt: "spec it", mode: "plan" as const }, BUILD] : name === "plan_mode" ? [{ prompt: "spec it", mode: "plan" as const }] : [BUILD];
    const replies: Record<typeof name, (Partial<ChatResult> | Error)[]> = {
      simple: [{ toolCalls: [call("c1", "read_file", { path: "index.html" })] }, { content: "Read it." }],
      multi_turn: [{ content: "# Spec" }, { content: "Built it." }],
      usage_limit: [new LLMError("OpenRouter 429: Rate limit exceeded: free-models-per-day", 429, true, "3600")],
      unauthenticated: [new LLMError("Anthropic 401: invalid x-api-key sk-ant-api03-Zx9bQ2mVt7Lr4Kp8", 401, false)],
      plan_mode: [{ toolCalls: [call("w1", "write_file", { path: "x.txt", content: "no" }), call("s1", "shell", { command: "touch y" })] }, { content: "# Spec" }],
    };
    return { host: toolHost(), inputs, llm: model(replies[name]) };
  }
  const inputs = name === "multi_turn" ? [{ prompt: "spec it", mode: "plan" as const }, BUILD] : name === "plan_mode" ? [{ prompt: "spec it", mode: "plan" as const }] : name === "simple" && info.id === "claude-code" ? [{ prompt: "Fix the checkout bug", mode: "build" as const }] : name === "simple" ? [{ prompt: "do it", mode: "build" as const }] : [BUILD];
  if (name === "multi_turn" && info.id === "claude-code") inputs.splice(1, 1, { prompt: "build it", mode: "build" });
  return { host: replayHost(fixture(name, info.id), { cwd: CWD }), inputs };
}

describe("fixtures", () => {
  it.runIf(process.env.CONVERT_FIXTURES === "1")("writes the scenario fixtures when asked", async () => {
    expect((await writeScenarioFixtures(ROOT)).length).toBeGreaterThan(0);
  });
});

describe.each(agents)("$id contract", (info) => {
  const caps = info.capabilities;
  const replayed = info.id !== "shipwith";

  it("declares capabilities that its fixtures exercise", () => {
    if (!replayed) return;
    for (const s of ["simple", "usage_limit", "unauthenticated"]) expect(has(s, info.id), `${s}/${info.id}.ndjson`).toBe(true);
    if (caps.sessions.resume) expect(has("multi_turn", info.id)).toBe(true);
    if (caps.planning.planMode) expect(has("plan_mode", info.id)).toBe(true);
    if (caps.approvals.structured) expect(has("approval", info.id)).toBe(true);
    // A host it can't run on would be a lie in the registry.
    expect(info.hosts.length).toBeGreaterThan(0);
  });

  it("probe has no side effects", async () => {
    const host = replayHost([{ kind: "meta", driver: info.id, protocol: "probe", version: "unknown", scenario: "probe", source: "converted" }], {
      execs: { "claude --version": { stdout: "2.1.0 (Claude Code)" }, "claude auth status": { stdout: '{"loggedIn":true}' }, "codex --version": { stdout: "codex-cli 0.98.0" }, "codex login status": { stdout: "Logged in using ChatGPT" } },
    });
    await info.driver.probe(host);
    // Only version and status reads: never a login, never a spawned session.
    for (const cmd of host.execs) expect(cmd).toMatch(/^(claude|codex) (--version|auth status|login status)$/);
  });

  it("simple turn: events are upserts with stable ids", async () => {
    const s = scenario(info, "simple");
    const [{ events, turn }] = await run(info, s.host, s.inputs, s.llm);
    expect(turn.status).toBe("completed");
    expect(events.filter((e) => e.type === "turn.terminal")).toHaveLength(1);
    expect(events.at(-1)?.type).toBe("turn.terminal");
    // An item keeps its kind and name across its updates; a done item never goes back to running.
    const seen = new Map<string, { kind: string; name: string; done: boolean }>();
    for (const e of events) {
      if (e.type !== "item.updated") continue;
      const prev = seen.get(e.id);
      if (prev) {
        expect([e.kind, e.name]).toEqual([prev.kind, prev.name]);
        expect(prev.done && e.status === "running").toBe(false);
      }
      seen.set(e.id, { kind: e.kind, name: e.name, done: e.status !== "running" });
    }
    if (replayed) expect((s.host as ReturnType<typeof replayHost>).done()).toBe(true);
  });

  it.skipIf(!caps.sessions.resume)("multi turn resumes the same session", async () => {
    const s = scenario(info, "multi_turn");
    const turns = await run(info, s.host, s.inputs, s.llm);
    expect(turns.map((t) => t.turn.status)).toEqual(["completed", "completed"]);
    const ids = turns.map((t) => t.events.find((e) => e.type === "session.updated")).map((e) => (e as Extract<AgentEvent, { type: "session.updated" }>)?.sessionId);
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBe(ids[0]);
    // The replay checked the second turn's spawn/request (--resume, the same threadId).
    expect((s.host as ReturnType<typeof replayHost>).done()).toBe(true);
  });

  it.skipIf(!caps.turns.interrupt)("interrupt before the first event is a race, not a crash", async () => {
    const s = scenario(info, "simple");
    const driver = s.llm ? makeShipwithDriver(s.llm) : info.driver;
    const session = driver.openSession({ host: s.host, cwd: CWD, llm: s.llm ? { apiKey: "k", baseUrl: "https://x", model: "m" } : null });
    const events = session.runTurn(s.inputs[0]);
    await session.interrupt();
    const turn = await collectTurn(events);
    expect(["completed", "interrupted", "failed"]).toContain(turn.status);
    await session.close();
  });

  it("usage limit maps to {reason: 'usage_limit', resetAt}", async () => {
    const s = scenario(info, "usage_limit");
    const [{ turn }] = await run(info, s.host, s.inputs, s.llm);
    expect(turn.status).toBe("failed");
    expect(turn.failure?.reason).toBe("usage_limit");
    // When the vendor says it lifts: an epoch (Claude Code), "try again in…" (Codex), Retry-After (HTTP).
    expect(turn.failure?.resetAt).toBeGreaterThan(0);
  });

  it("unauthenticated maps to {reason: 'unauthenticated'}", async () => {
    const s = scenario(info, "unauthenticated");
    const [{ turn }] = await run(info, s.host, s.inputs, s.llm);
    expect(turn.status).toBe("failed");
    expect(turn.failure?.reason).toBe("unauthenticated");
  });

  it("error text is redacted before it leaves the driver", async () => {
    const s = scenario(info, "unauthenticated");
    const [{ events, turn }] = await run(info, s.host, s.inputs, s.llm);
    const out = JSON.stringify([events, turn]);
    expect(out).not.toMatch(/sk-(ant-api03|proj)-[A-Za-z0-9]{8}/);
    expect(turn.error).toMatch(/\[redacted\]/);
  });

  it("plan mode makes no writes", async () => {
    const s = scenario(info, "plan_mode");
    const [{ turn }] = await run(info, s.host, s.inputs, s.llm);
    expect(turn.status).toBe("completed");
    // Agents enforce plan mode natively (the replay checked the flag / sandbox); the harness refuses its write tools.
    for (const cmd of s.host.execs) expect(cmd).not.toMatch(/base64 --decode >|touch|mkdir|rm /);
    if (replayed) expect((s.host as ReturnType<typeof replayHost>).done()).toBe(true);
  });
});

// ---------------------------------------------------------------- api drivers (06 §2.2)

/** A vendor API on fetch: a model list, chat completions (plain or SSE), or an error. */
function vendor(opts: { status?: number; body?: string; retryAfter?: string } = {}) {
  const seen: { url: string; body: any }[] = [];
  const f: typeof fetch = async (input, init) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    seen.push({ url, body });
    if (opts.status) return new Response(opts.body ?? "{}", { status: opts.status, headers: opts.retryAfter ? { "retry-after": opts.retryAfter } : {} });
    const anthropic = url.endsWith("/v1/messages");
    if (body?.stream) {
      const events = anthropic
        ? [
            { type: "message_start", message: { model: "m", usage: { input_tokens: 7, output_tokens: 1 } } },
            { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
            { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hel" } },
            { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "lo" } },
            { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 3 } },
            { type: "message_stop" },
          ].map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
        : [
            { model: "m", choices: [{ delta: { content: "Hel" } }] },
            { choices: [{ delta: { content: "lo" }, finish_reason: "stop" }] },
            { choices: [], usage: { prompt_tokens: 7, completion_tokens: 3 } },
          ]
            .map((c) => `data: ${JSON.stringify(c)}\n\n`)
            .concat("data: [DONE]\n\n");
      return new Response(events.join(""), { headers: { "content-type": "text/event-stream" } });
    }
    return Response.json(
      anthropic
        ? { model: "m", content: [{ type: "text", text: "Hello" }], stop_reason: "end_turn", usage: { input_tokens: 7, output_tokens: 3 } }
        : { model: "m", choices: [{ message: { content: "Hello" }, finish_reason: "stop" }], usage: { prompt_tokens: 7, completion_tokens: 3 } },
    );
  };
  return { f, seen };
}

const apiCases = apis.flatMap((d): { id: string; spec: Omit<ApiLlmSpec, "apiKey"> }[] =>
  d.flavors ? FLAVOR_IDS.map((flavor) => ({ id: `${d.id}:${flavor}`, spec: { driver: d.id, flavor, baseUrl: "https://vendor.test/v1" } })) : [{ id: d.id, spec: { driver: d.id, baseUrl: "https://vendor.test/v1" } }],
);
const REQ: ChatRequest = { model: "m", messages: [{ role: "user", content: "hi" }] };

describe.each(apiCases)("$id api contract", ({ spec }) => {
  const llm = (f: typeof fetch) => createApiLLM({ ...spec, apiKey: "sk-test-key-123456" }, { fetch: f, maxRetries: 0 });

  it("chat and stream agree", async () => {
    const v = vendor();
    const chat = await llm(v.f).chat(REQ);
    const streamed = await collectStream(llm(v.f).stream!(REQ), "m");
    expect(streamed.content).toBe(chat.content);
    expect(streamed.usage.completionTokens).toBe(chat.usage.completionTokens);
    expect(v.seen.at(-1)?.body.stream).toBe(true);
  });

  it("a 429 maps to usage_limit with resetAt from Retry-After", async () => {
    const { classifyFailure } = await import("../../src");
    const err = (await llm(vendor({ status: 429, body: '{"error":"rate limited"}', retryAfter: "120" }).f)
      .chat(REQ)
      .catch((e) => e)) as LLMError;
    expect(err).toBeInstanceOf(LLMError);
    const f = classifyFailure({ message: err.message, status: err.status, retryAfter: err.retryAfter });
    expect(f.reason).toBe("usage_limit");
    expect(f.resetAt).toBeGreaterThan(Date.now() + 100_000);
  });

  it("a 401 maps to unauthenticated, redacted", async () => {
    const { classifyFailure } = await import("../../src");
    const err = (await llm(vendor({ status: 401, body: '{"error":"invalid key sk-test-key-123456"}' }).f)
      .chat(REQ)
      .catch((e) => e)) as LLMError;
    const f = classifyFailure({ message: err.message, status: err.status });
    expect(f.reason).toBe("unauthenticated");
    expect(f.message).not.toContain("sk-test-key-123456");
  });
});
