// The runtime layer's pure logic (06-testing.md §3): redact and failure mapping, capability
// fallbacks, option descriptors, roles and failover, the handoff builder, the catalog merge, the
// flavors and the registry, and runner protocol v4.
import { describe, expect, it } from "vitest";
import {
  buildHandoff,
  classifyFailure,
  compareVersions,
  compatAdvisory,
  createApiLLM,
  credentialFields,
  defaultChain,
  defaultRuntime,
  explainChain,
  fallbackFor,
  HandoffError,
  HARNESS_CAPABILITIES,
  mergeModels,
  newerCatalog,
  OpenAICompatible,
  parseModelList,
  parseResetAt,
  parseRunnerMessage,
  redact,
  resolveOptions,
  RoleRun,
  satisfies,
  advanceFlow,
  validateCatalog,
  type Capabilities,
  type Catalog,
  type LinkState,
  type ModelSelection,
  type RunFailure,
} from "../src";

describe("redact", () => {
  it.each([
    ["see https://x.test/cb?code=abc123&token=zzz", "https://x.test/cb?[redacted]"],
    ["Authorization: Bearer eyJhbGciOi.abcdefgh", "Bearer [redacted]"],
    ["github_token=ghs_abcdefghijklmnopqrstuvwxyz", "github_token=[redacted]"],
    ["key sk-ant-api03-Zx9bQ2mVt7Lr4Kp8 rejected", "sk-ant-[redacted]"],
    ["key sk-proj-Qm3vX8tLr2Kp9Wd4 rejected", "sk-[redacted]"],
    ["gemini AIzaSyA1234567890abcdefghijklmnopq bad", "AIza[redacted]"],
  ])("%s", (input, keep) => {
    const out = redact(input);
    expect(out).toContain(keep);
    expect(redact(out)).toBe(out); // idempotent
  });
  it("leaves ordinary text alone", () => {
    expect(redact("npm test failed in src/app.ts: 3 passed, 1 failed")).toBe("npm test failed in src/app.ts: 3 passed, 1 failed");
  });
});

describe("failures", () => {
  const now = Date.UTC(2026, 9, 30, 12, 0);
  it("reads a reset time from each vendor's phrasing", () => {
    expect(parseResetAt("Claude AI usage limit reached|1893456000", now)).toBe(1893456000_000);
    expect(parseResetAt("5-hour limit reached ∙ resets 3:40pm", now)).toBe(Date.UTC(2026, 9, 30, 15, 40));
    expect(parseResetAt("limit reached, resets 9am", now)).toBe(Date.UTC(2026, 9, 31, 9, 0)); // tomorrow: 9am already passed
    expect(parseResetAt("Try again in 2 hours 5 minutes.", now)).toBe(now + 2 * 3_600_000 + 5 * 60_000);
    expect(parseResetAt("nothing about time", now)).toBeNull();
  });
  it.each<[Parameters<typeof classifyFailure>[0], RunFailure["reason"]]>([
    [{ message: "OpenRouter 402: insufficient credits", status: 402 }, "usage_limit"],
    [{ message: "x", status: 429, retryAfter: "60" }, "usage_limit"],
    [{ message: "You've hit your usage limit (usageLimitExceeded)" }, "usage_limit"],
    [{ message: "Invalid API key · Please run /login" }, "unauthenticated"],
    [{ message: "x", status: 401 }, "unauthenticated"],
    [{ message: "bash: claude: command not found" }, "not_installed"],
    [{ message: "fetch failed: ECONNRESET" }, "transport_error"],
    [{ message: "Anthropic 529: overloaded", status: 529 }, "provider_error"],
    [{ message: "x", status: 400 }, "validation_error"],
    [{ message: "something odd" }, "unknown"],
  ])("%j → %s", (input, reason) => {
    const f = classifyFailure({ ...input, now });
    expect(f.reason).toBe(reason);
    if (input.retryAfter) expect(f.resetAt).toBe(now + 60_000);
  });
});

describe("capability fallbacks", () => {
  const caps = (patch: (c: Capabilities) => void): Capabilities => {
    const c = structuredClone(HARNESS_CAPABILITIES);
    patch(c);
    return c;
  };
  it.each([
    ["steer", caps((c) => (c.turns.steer = "native")), "native"],
    ["steer", caps((c) => ((c.turns.steer = "none"), (c.turns.interrupt = true))), "restart"],
    ["steer", caps((c) => ((c.turns.steer = "none"), (c.turns.interrupt = false))), "queue"],
    ["resume", caps((c) => (c.sessions.resume = false)), "handoff"],
    ["structuredApprovals", caps((c) => ((c.approvals.structured = false), (c.approvals.modes = ["auto", "plan"]))), "restrict"],
    ["planMode", caps((c) => (c.planning.planMode = false)), "read_only_host"],
    ["mcpTools", caps((c) => (c.context.mcpTools = false)), "unavailable"],
    ["images", caps((c) => (c.context.images = false)), "file_paths"],
  ] as const)("%s → %s", (need, c, kind) => {
    const f = fallbackFor(c, need);
    expect(f.kind).toBe(kind);
    if (f.kind === "restrict") expect(f.mode).toBe("plan"); // the most restrictive the agent enforces
  });
});

describe("option descriptors", () => {
  const effort = { id: "effort", kind: "select" as const, label: "Effort", options: [{ id: "low", label: "Low" }, { id: "medium", label: "Medium", default: true }] };
  it("defaults, then keeps only values a descriptor offers", () => {
    expect(resolveOptions([effort], [])).toEqual({ effort: "medium" });
    expect(resolveOptions([effort], [{ id: "effort", value: "low" }])).toEqual({ effort: "low" });
    expect(resolveOptions([effort], [{ id: "effort", value: "ultra" }, { id: "nope", value: true }])).toEqual({ effort: "medium" });
  });
});

// ---------------------------------------------------------------- roles and failover

describe("resolveRole / failover", () => {
  const now = 1_000_000;
  const chain: ModelSelection[] = ["a", "b", "c", "d", "e", "f"].map((id) => ({ connectionId: `con_${id}`, model: "m" }));
  const states: Record<string, LinkState> = {
    con_a: { disabled: true, auth: "authenticated", online: true },
    con_b: { disabled: false, auth: "unauthenticated", online: true },
    con_c: { disabled: false, auth: "authenticated", online: false },
    con_d: { disabled: false, auth: "authenticated", online: true },
    con_e: { disabled: false, auth: "unknown", online: true },
  };
  const ctx = (cooldowns = [{ connectionId: "con_d", until: now + 10 }]) => ({ state: (id: string) => states[id] ?? null, cooldowns, now });

  it("skips disabled, signed-out, offline, cooling-down and missing links", () => {
    expect(explainChain(chain, ctx()).map((l) => l.skip)).toEqual(["disabled", "signed_out", "offline", "cooldown", null, "missing"]);
  });

  it("fails over on a usage limit, recording the cooldown, until the chain is exhausted", () => {
    const run = new RoleRun(chain, { onUsageLimit: "failover", maxWaitMin: 60 }, { state: (id) => states[id] ?? null, cooldowns: [], now: () => now });
    expect(run.next()?.connectionId).toBe("con_d");
    const d = run.fail({ reason: "usage_limit", message: "limit", resetAt: now + 5_000, retryable: false });
    expect(d).toEqual({ action: "failover", cooldown: { connectionId: "con_d", until: now + 5_000, reason: "usage_limit" } });
    expect(run.failovers[0]).toMatchObject({ from: { connectionId: "con_d" }, to: { connectionId: "con_e" } });
    expect(run.next()?.connectionId).toBe("con_e");
    expect(run.fail({ reason: "unauthenticated", message: "x", retryable: false }).action).toBe("failover");
    expect(run.next()).toBeNull();
    expect(run.newCooldowns()).toHaveLength(1);
  });

  it("waits for a reset within maxWaitMin, and fails over past it", () => {
    const mk = () => new RoleRun(chain, { onUsageLimit: "wait", maxWaitMin: 30 }, { state: (id) => states[id] ?? null, cooldowns: [], now: () => now });
    let run = mk();
    run.next();
    expect(run.fail({ reason: "usage_limit", message: "", resetAt: now + 10 * 60_000, retryable: false })).toMatchObject({ action: "wait", until: now + 10 * 60_000 });
    run = mk();
    run.next();
    expect(run.fail({ reason: "usage_limit", message: "", resetAt: now + 90 * 60_000, retryable: false }).action).toBe("failover");
  });

  it("retries transport errors on the same link and stops on a bad request", () => {
    const run = new RoleRun(chain, { onUsageLimit: "failover", maxWaitMin: 0 }, { state: (id) => states[id] ?? null, cooldowns: [], now: () => now });
    run.next();
    expect(run.fail({ reason: "transport_error", message: "", retryable: true }).action).toBe("retry");
    expect(run.fail({ reason: "validation_error", message: "", retryable: false }).action).toBe("fail");
    expect(run.next()?.connectionId).toBe("con_d");
  });

  it("default chains: coding prefers the user's agents, chat only api connections", () => {
    const conns = [
      { id: "con_api", family: "api" as const, driver: "openrouter", defaultModel: "or/m", fastModel: "or/f" },
      { id: "con_cc", family: "agent" as const, driver: "claude-code", defaultModel: "sonnet" },
    ];
    expect(defaultChain("code.builder", conns).map((l) => l.connectionId)).toEqual(["con_cc", "con_api"]);
    expect(defaultChain("chat", conns)).toEqual([{ connectionId: "con_api", model: "or/m" }]);
    expect(defaultChain("fast", conns)).toEqual([{ connectionId: "con_api", model: "or/f" }]);
  });
});

describe("handoff", () => {
  const input = {
    reason: "Claude Max hit its 5-hour limit (resets 3:40pm).",
    spec: "# Spec\n" + "Make the checkout faster. ".repeat(400),
    acceptance: ["Checkout under 200ms", "x".repeat(500)],
    diffStat: " src/app.ts | 4 ++--\n 1 file changed",
    turns: [
      { role: "user" as const, text: "old turn" },
      { role: "user" as const, text: "start" },
      { role: "assistant" as const, text: "Ran the tests", commands: ["pnpm test"] },
    ],
    instruction: "Finish the change and run the tests.",
  };

  it("is deterministic, keeps the last two turns, compacts rows", () => {
    const a = buildHandoff(input);
    expect(buildHandoff(input).text).toBe(a.text);
    expect(a.text).not.toContain("old turn");
    expect(a.text).toContain("$ pnpm test");
    expect(a.text).toContain(`${"x".repeat(239)}…`);
    expect(a.text.endsWith("Finish the change and run the tests.")).toBe(true);
  });

  it("caps to the budget, cutting the spec before anything else", () => {
    const h = buildHandoff(input, 1000);
    expect(h.tokens).toBeLessThanOrEqual(1000);
    expect(h.dropped).toContain("spec_tail");
    expect(h.text).toContain("Checkout under 200ms");
    expect(h.text).toContain("Finish the change and run the tests.");
  });

  it("never truncates the newest instruction: fails loudly instead", () => {
    expect(() => buildHandoff({ ...input, instruction: "do this ".repeat(5000) }, 1000)).toThrow(HandoffError);
  });
});

// ---------------------------------------------------------------- catalog

describe("catalog", () => {
  const catalog = (updatedAt: string, extra: Partial<Catalog> = {}): Catalog => ({
    version: 1,
    updatedAt,
    profiles: { eff: { options: [{ id: "effort", kind: "select", label: "Effort", options: [{ id: "high", label: "High", default: true }] }] } },
    drivers: {
      "claude-code": {
        compat: [{ range: "<2.0.0", status: "unsupported", message: "Too old", command: "claude update" }],
        models: [
          { id: "opus", label: "Opus", tier: "frontier", profile: "eff" },
          { id: "opus-next", label: "Opus Next", tier: "frontier", minCliVersion: "2.2.0" },
        ],
      },
    },
    ...extra,
  });

  it("merges live and catalog: catalog metadata wins, unknown live models stay selectable", () => {
    const m = mergeModels({ catalog: catalog("2026-10-30T00:00:00Z"), driverId: "claude-code", live: ["opus", "claude-haiku-9"], cliVersion: "2.1.0" });
    expect(m.map((x) => x.id)).toEqual(["opus", "opus-next", "claude-haiku-9"]);
    expect(m[0]).toMatchObject({ label: "Opus", tier: "frontier", options: [{ id: "effort" }] });
    expect(m[1].status).toBe("update_required");
    expect(m[2]).toMatchObject({ tier: "fast", vendor: "anthropic" });
  });

  it("newer updatedAt wins; an invalid remote never replaces a good copy", () => {
    const old = catalog("2026-10-01T00:00:00Z");
    expect(newerCatalog(old, catalog("2026-10-30T00:00:00Z"))?.updatedAt).toBe("2026-10-30T00:00:00Z");
    expect(newerCatalog(old, catalog("2026-09-01T00:00:00Z"))).toBe(old);
    expect(newerCatalog(old, { ...catalog("2027-01-01T00:00:00Z"), version: 2 })).toBe(old);
    expect(validateCatalog({ ...old, drivers: { x: { models: [{ id: "default" }] } } })).toBeNull();
    expect(validateCatalog({ ...old, drivers: { x: { models: [{ id: "a", profile: "missing" }] } } })).toBeNull();
  });

  it("versions and compat advisories", () => {
    expect(compareVersions("2.10.0", "2.9.9")).toBe(1);
    expect(satisfies("2.1.0", ">=2.0.0 <3")).toBe(true);
    expect(satisfies("1.9.0", ">=2.0.0")).toBe(false);
    expect(compatAdvisory(catalog("2026-10-30T00:00:00Z"), "claude-code", "1.4.0")).toEqual({ kind: "unsupported", message: "Too old", command: "claude update" });
    expect(compatAdvisory(catalog("2026-10-30T00:00:00Z"), "claude-code", "2.1.0")).toBeNull();
  });
});

// ---------------------------------------------------------------- flavors and the registry

describe("flavors and the registry", () => {
  it("knows driver[:flavor] ids, and only real flavors", () => {
    const r = defaultRuntime();
    expect(r.isKnown("openai-compatible:groq")).toBe(true);
    expect(r.isKnown("openai-compatible")).toBe(false);
    expect(r.isKnown("openai-compatible:nope")).toBe(false);
    expect(r.isKnown("claude-code")).toBe(true);
    expect(r.isKnown("gemini")).toBe(false);
    expect(r.hostsFor("openai-compatible:ollama")).toEqual(["runner"]);
  });

  it("filters each vendor's model list", () => {
    expect(parseModelList({ driver: "openai-compatible", flavor: "google" }, { data: [{ id: "models/gemini-3.8-flash" }, { id: "models/text-embedding-004" }] })).toEqual(["gemini-3.8-flash"]);
    expect(parseModelList({ driver: "openai-compatible", flavor: "openai" }, { data: [{ id: "gpt-5.6-terra" }, { id: "whisper-1" }, { id: "gpt-image-1" }] })).toEqual(["gpt-5.6-terra"]);
  });

  it("applies quirks without vendor checks in the client: OpenAI reasoning models", async () => {
    let body: any;
    const llm = createApiLLM({ driver: "openai-compatible", flavor: "openai", apiKey: "k" }, { fetch: async (_u, init) => ((body = JSON.parse(String(init!.body))), Response.json({ choices: [{ message: { content: "ok" } }] })) });
    await llm.chat({ model: "gpt-5.6-terra", messages: [{ role: "user", content: "hi" }], maxTokens: 50, temperature: 0.2, effort: "low" });
    expect(body).toMatchObject({ max_completion_tokens: 50, reasoning_effort: "low" });
    expect(body.temperature).toBeUndefined();
    expect(body.max_tokens).toBeUndefined();
    expect(llm).toBeInstanceOf(OpenAICompatible);
  });

  it("needs a URL for proxies, and no key for local servers", () => {
    expect(() => createApiLLM({ driver: "openai-compatible", flavor: "litellm", apiKey: "k" })).toThrow(/URL/);
    expect(credentialFields("openai-compatible:litellm").map((f) => f.id)).toEqual(["apiKey", "baseUrl"]);
    expect(credentialFields("openai-compatible:ollama").map((f) => f.id)).toEqual(["baseUrl"]);
    expect(credentialFields("anthropic")).toEqual([{ id: "apiKey", label: "API key", secret: true, placeholder: "sk-ant-…" }]);
  });

  it("sign-in flows only move forward, and expire", () => {
    const f = { id: "flow_1", connectionId: "con_1", phase: "waiting" as const, expiresAt: 100 };
    expect(advanceFlow(f, "verifying", 50).phase).toBe("verifying");
    expect(advanceFlow(f, "succeeded", 50).phase).toBe("waiting"); // must verify first
    expect(advanceFlow(f, "verifying", 150).phase).toBe("failed");
    expect(advanceFlow({ ...f, phase: "succeeded" }, "cancelled", 50).phase).toBe("succeeded");
  });
});

// ---------------------------------------------------------------- runner protocol v4

describe("runner protocol v4", () => {
  const hello = (extra: Record<string, unknown>) => JSON.stringify({ type: "hello", protocol: 4, name: "mac", platform: "darwin", version: "0.4.0", active: [], ...extra });
  const agent = (id: string, more: Record<string, unknown> = {}) => ({ id, installed: true, version: "1.0", auth: "authenticated", ...more });

  it("accepts unknown agent ids and flags them, instead of dropping the socket", () => {
    const m = parseRunnerMessage(hello({ agents: [agent("claude-code", { account: { email: "me@x.dev" } }), agent("gemini:acp"), agent("openai-compatible:ollama", { models: [{ id: "qwen3:8b" }] })] }));
    expect(m?.type).toBe("hello");
    if (m?.type !== "hello") return;
    expect(m.agents.map((a) => [a.id, a.supported])).toEqual([
      ["claude-code", true],
      ["gemini:acp", false],
      ["openai-compatible:ollama", true],
    ]);
    // Older server code reads `drivers`: the known agents in DriverStatus shape.
    expect(m.drivers).toEqual([{ id: "claude-code", status: { installed: true, version: "1.0", signedIn: true, account: "me@x.dev" } }]);
    expect(m.agents[2].models?.[0]).toMatchObject({ id: "qwen3:8b", tier: "strong" });
  });

  it("maps a v3 hello's drivers to agents", () => {
    const m = parseRunnerMessage(JSON.stringify({ type: "hello", protocol: 3, name: "mac", platform: "darwin", version: "0.3.0", active: [], drivers: [{ id: "codex", status: { installed: true, version: "0.98", signedIn: null } }, { id: "cursor", status: { installed: true } }] }));
    expect(m?.type === "hello" && m.agents.map((a) => [a.id, a.auth, a.supported])).toEqual([
      ["codex", "unknown", true],
      ["cursor", "unknown", false],
    ]);
  });

  it("checks shapes and caps sizes", () => {
    expect(parseRunnerMessage(hello({ agents: [agent("Bad Id")] }))).toBeNull();
    expect(parseRunnerMessage(hello({ agents: [{ ...agent("codex"), auth: "maybe" }] }))).toBeNull();
    expect(parseRunnerMessage(hello({ agents: Array.from({ length: 33 }, (_, i) => agent(`a${i}x`)) }))).toBeNull();
    expect(parseRunnerMessage(hello({ agents: [agent("codex", { models: Array.from({ length: 201 }, (_, i) => ({ id: `m${i}` })) })] }))).toBeNull();
    const usage = parseRunnerMessage(JSON.stringify({ type: "status", agents: [agent("claude-code", { usage: { checkedAt: 1, windows: [{ id: "5h", kind: "session", label: "5-hour", usedPercent: 140, resetsAt: 9 }] } })] }));
    expect(usage?.type === "status" && usage.agents[0].usage?.windows[0].usedPercent).toBe(100);
  });

  it("carries a job failure's reason, redacted", () => {
    const m = parseRunnerMessage(JSON.stringify({ type: "result", jobId: "job_abcdef12", result: { ok: false, error: "bad key sk-ant-api03-Zx9bQ2mVt7Lr4Kp8", failure: { reason: "usage_limit", message: "limit sk-ant-api03-Zx9bQ2mVt7Lr4Kp8", resetAt: 5, retryable: false } } }));
    expect(m?.type === "result" && m.result).toMatchObject({ error: "bad key sk-ant-[redacted]", failure: { reason: "usage_limit", resetAt: 5, message: "limit sk-ant-[redacted]" } });
    const junk = parseRunnerMessage(JSON.stringify({ type: "result", jobId: "job_abcdef12", result: { ok: false, failure: { reason: "nope", message: "x" } } }));
    expect(junk?.type === "result" && junk.result.failure).toBeUndefined();
  });
});
