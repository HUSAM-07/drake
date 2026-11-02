// A bot's "Your setup" facts, from the rows it loads: what serves it, its connections, the machines.
import { describe, expect, it } from "vitest";
import type { BotConfig, RunnerInfo } from "@shipwith/core";
import type { ConnectionRow } from "../src/connections/store";
import { setupFacts } from "../src/setup-facts";

const bot = { id: "bot_1", accountId: "acc_1", name: "Scout", handle: "scout", role: "", emoji: "", color: "", timezone: "UTC", createdAt: 0 } as BotConfig;

const row = (p: Partial<ConnectionRow>): ConnectionRow => ({
  id: "con_0000000000",
  account_id: "acc_1",
  driver: "openrouter",
  flavor: null,
  label: "OpenRouter",
  color: null,
  host: "server",
  config_enc: null,
  public: "{}",
  status: JSON.stringify({ checkedAt: 1, installed: null, version: null, auth: "authenticated" }),
  continuation_key: null,
  disabled: 0,
  created_at: 0,
  updated_at: 0,
  ...p,
});

const studio: RunnerInfo = {
  id: "run_1",
  name: "Studio",
  platform: "darwin",
  drivers: [],
  agents: [
    { id: "claude-code", installed: true, version: "2.1.0", auth: "authenticated", account: { email: "me@example.com" }, supported: true },
    { id: "codex", installed: true, version: "0.5.0", auth: "unauthenticated", supported: true },
    { id: "openai-compatible:ollama", installed: false, version: null, auth: "unknown", supported: true },
  ],
  connected: true,
  lastSeen: 5,
  chat: true,
};

describe("setup facts", () => {
  it("a plan bot runs in Claude Code on the user's machine, with an API model for background work", () => {
    const f = setupFacts({ bot: { ...bot, provider: "claude-code" }, model: null, background: { provider: "openrouter", model: "openai/gpt-5-mini" }, chatRunnerId: null }, [], [studio]);
    expect(f.self).toEqual({ model: null, via: "Claude Code, signed in with the user's own Claude plan", runsOn: "Studio, the user's machine", background: "openai/gpt-5-mini via OpenRouter" });
    // Only agent CLIs, by their names.
    expect(f.machines[0].agents.map((a) => `${a.label}:${a.auth}`)).toEqual(["Claude Code:authenticated", "Codex:unauthenticated"]);
  });

  it("a plan bot with no machine online says chat can't run", () => {
    const f = setupFacts({ bot: { ...bot, provider: "claude-code" }, model: null, background: null, chatRunnerId: null }, [], [{ ...studio, connected: false }]);
    expect(f.self.runsOn).toMatch(/none is online/);
    expect(f.self.background).toMatch(/can't run/);
  });

  it("a bot on a connection names it, and where it runs", () => {
    const rows = [row({ id: "con_aaaaaaaaaa", label: "Claude · personal", driver: "claude-code", host: "runner:run_1" }), row({ id: "con_bbbbbbbbbb", disabled: 1 })];
    const f = setupFacts({ bot: { ...bot, modelSelection: { connectionId: "con_aaaaaaaaaa", model: "claude-sonnet-5-5" } }, model: "claude-sonnet-5-5", background: null, chatRunnerId: null }, rows, [studio]);
    expect(f.self).toMatchObject({ model: "claude-sonnet-5-5", via: 'the user\'s "Claude · personal" connection (agent CLI on the user\'s plan)', runsOn: "Studio" });
    expect(f.connections).toEqual([
      { label: "Claude · personal", kind: "agent CLI on the user's plan", state: "ready", machine: "Studio" },
      { label: "OpenRouter", kind: "API key", state: "turned off", machine: null },
    ]);
  });

  it("connection states: signed out, machine offline, usage limit", () => {
    const rows = [
      row({ label: "A", status: JSON.stringify({ checkedAt: 1, installed: null, version: null, auth: "unauthenticated" }) }),
      row({ label: "B", driver: "codex", host: "runner:run_1" }),
      row({ label: "C", status: JSON.stringify({ checkedAt: 1, installed: null, version: null, auth: "authenticated", usage: { windows: [{ id: "w", kind: "weekly", label: "Week", usedPercent: 100 }] } }) }),
    ];
    const f = setupFacts({ bot, model: "m", background: null, chatRunnerId: null }, rows, [{ ...studio, connected: false }]);
    expect(f.connections.map((c) => c.state)).toEqual(["signed out", "its machine is offline", "at its usage limit"]);
    expect(f.self).toMatchObject({ via: "OpenRouter", runsOn: "shipwith's servers" });
  });
});
