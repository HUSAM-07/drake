import { describe, expect, it } from "vitest";
import { connectionView } from "../../test/fixtures";
import type { ConnectionView } from "./api";
import { botProviderOf, botSelection, chatCapable, SHARED_OPENROUTER, continuationKey, hostChoices, hostLabel, hostOnline, inUseRoles, needsRecovery, recoveryText, redactEmail, statusKey, statusView, usageBars, type RunnerLite } from "./connections.logic";

const NOW = Date.UTC(2026, 9, 31, 12, 0);
const mac: RunnerLite = { id: "run_mac", name: "MacBook Pro", connected: true };
const off: RunnerLite = { id: "run_mac", name: "MacBook Pro", connected: false };
const ctx = (runners: RunnerLite[] = [mac], extra = {}) => ({ runners, now: NOW, ...extra });

const claude = (status: ConnectionView["status"], more: Partial<ConnectionView> = {}) => connectionView({ driverId: "claude-code", driver: "claude-code", family: "agent", host: "runner:*", label: "Claude · work", status, ...more });
const ok = { checkedAt: NOW, installed: true, version: "2.3.0", auth: "authenticated" as const };

describe("statusView", () => {
  it("follows the order of the status table", () => {
    expect(statusView(claude(null), ctx()).headline).toBe("Checking…");
    expect(statusView(claude(ok), ctx([off]))).toMatchObject({ kind: "offline", headline: "MacBook Pro is offline", action: { kind: "copy" } });
    expect(statusView(claude(ok, { disabled: true }), ctx([off]))).toMatchObject({ kind: "off", headline: "Off", tone: "quiet" });
    expect(statusView(claude({ ...ok, installed: false, auth: "unknown" }), ctx())).toMatchObject({ kind: "not_installed", detail: "`claude` isn't on MacBook Pro's PATH.", action: { kind: "install", command: "npm install -g @anthropic-ai/claude-code" } });
    expect(statusView(claude({ ...ok, auth: "unauthenticated" }), ctx())).toMatchObject({ kind: "signed_out", detail: "Sign in to your Claude account.", action: { kind: "sign_in" } });
  });

  it("says when no machine is connected at all", () => {
    expect(statusView(claude(null), ctx([]))).toMatchObject({ kind: "offline", headline: "No machine connected", action: { kind: "copy" } });
  });

  it("says Signed in with the plan and a redacted email, quietly", () => {
    const v = statusView(claude({ ...ok, account: { email: "alice@gmail.com", plan: "Max" } }), ctx());
    expect(v).toEqual({ kind: "ok", tone: "quiet", headline: "Signed in · Max", detail: "a•••@gmail.com", action: null });
  });

  it("names the window and the next link when a subscription is limited", () => {
    const resetsAt = Date.UTC(2026, 9, 31, 15, 40);
    const v = statusView(claude({ ...ok, usage: { checkedAt: NOW, windows: [{ id: "5h", kind: "session", label: "5-hour window", usedPercent: 100, resetsAt }] } }), ctx([mac], { failoverTo: "OpenRouter · Sonnet" }));
    expect(v.kind).toBe("limited");
    expect(v.headline).toMatch(/^Limited until /);
    expect(v.detail).toBe("5-hour window at 100%. Roles fail over to OpenRouter · Sonnet.");
  });

  it("tells a rejected key from a healthy one", () => {
    const key = (status: object) => connectionView({ driverId: "anthropic", driver: "anthropic", family: "api", host: "any", public: { last4: "9f2a" }, status: { checkedAt: NOW, installed: null, version: null, ...status } as never });
    expect(statusView(key({ auth: "authenticated", models: 23 }), ctx([]))).toMatchObject({ headline: "Connected", detail: "23 models · key ending 9f2a" });
    expect(statusView(key({ auth: "unauthenticated", error: { reason: "unauthenticated", message: "invalid x-api-key" } }), ctx([]))).toMatchObject({ kind: "key_rejected", detail: "Anthropic said: invalid x-api-key", action: { kind: "replace_key" } });
  });

  it("calls the Mac app's own runner This Mac", () => {
    expect(statusView(claude(ok, { host: "runner:run_mac" }), ctx([off], { thisRunnerId: "run_mac" })).headline).toBe("This Mac is offline");
  });

  it("passes advisories through with their command", () => {
    const v = statusView(claude({ ...ok, advisory: { kind: "update", message: "Update Claude Code to use the newest models.", command: "claude update" } }), ctx());
    expect(v).toMatchObject({ kind: "advisory", headline: "Update recommended", action: { kind: "update", command: "claude update" } });
  });
});

describe("hosts", () => {
  it("knows which runner a host means", () => {
    expect(hostOnline("runner:*", [off, { ...mac, id: "run_b" }])).toBe(true);
    expect(hostOnline("runner:run_mac", [off])).toBe(false);
    expect(hostOnline("server", [])).toBe(true);
  });

  it("labels where a connection runs", () => {
    const api = connectionView({ family: "api", host: "any" });
    expect(hostLabel(api, [])).toBe("shipwith servers");
    expect(hostLabel(claude(ok), [mac])).toBe("MacBook Pro (runner)");
    expect(hostLabel(claude(ok), [mac, { ...mac, id: "b" }])).toBe("Any of my machines");
    expect(hostLabel(claude(ok, { host: "runner:run_mac" }), [mac], "run_mac")).toBe("This Mac");
    expect(hostLabel(claude(ok, { host: "computer", family: "agent" }), [])).toBe("Any of my machines");
    expect(hostLabel(connectionView({ family: "api", host: "computer" }), [])).toBe("Cloud computer");
  });
});

describe("small facts", () => {
  it("redacts emails", () => {
    expect(redactEmail("alice@gmail.com")).toBe("a•••@gmail.com");
    expect(redactEmail(null)).toBe("");
  });

  it("turns usage to bars, hot from 90%", () => {
    const bars = usageBars({ checkedAt: NOW, installed: null, version: null, auth: "authenticated", usage: { checkedAt: NOW, windows: [{ id: "w", kind: "weekly", label: "Week", usedPercent: 91.6 }, { id: "s", kind: "session", label: "5h", usedPercent: 140 }] } });
    expect(bars).toEqual([
      { id: "w", label: "Week", percent: 92, hot: true },
      { id: "s", label: "5h", percent: 100, hot: true },
    ]);
  });

  it("lets api connections continue each other, agents only themselves", () => {
    expect(continuationKey({ id: "con_a", family: "api" })).toBe(continuationKey({ id: "con_b", family: "api" }));
    expect(continuationKey({ id: "con_a", family: "agent" })).not.toBe(continuationKey({ id: "con_b", family: "agent" }));
  });

  it("maps a connection to the provider a bot stores", () => {
    expect(botProviderOf({ driver: "openai-compatible", flavor: "xai", family: "api" })).toBe("xai");
    expect(botProviderOf({ driver: "claude-code", flavor: null, family: "agent" })).toBe("claude-code");
    expect(botProviderOf({ driver: "openai-compatible", flavor: "groq", family: "api" })).toBeNull();
    expect(botProviderOf({ driver: "codex", flavor: null, family: "agent" })).toBeNull();
  });
});

describe("recovery", () => {
  it("asks for a banner only when work can't run, and keys dismissal to the status", () => {
    const out = statusView(claude({ ...ok, auth: "unauthenticated" }), ctx());
    expect(needsRecovery(out)).toBe(true);
    expect(recoveryText({ label: "Claude · work" }, out)).toBe("Claude · work is signed out");
    expect(needsRecovery(statusView(claude(ok), ctx()))).toBe(false);
    const offline = statusView(claude(ok), ctx([off]));
    expect(recoveryText({ label: "Claude · work" }, offline)).toBe("Claude · work can't run: MacBook Pro is offline");
    expect(statusKey({ id: "con_1" }, out)).not.toBe(statusKey({ id: "con_1" }, offline));
  });
});

describe("a bot's selection", () => {
  it("finds the connection its provider name means, preferring the migrated one", () => {
    const later = connectionView({ id: "con_later", driver: "anthropic", driverId: "anthropic" });
    const migrated = connectionView({ id: "con_migrated", driver: "anthropic", driverId: "anthropic", public: { legacyKind: "llm:anthropic" } });
    expect(botSelection({ provider: "anthropic", model: "claude-opus-5-5" }, [later, migrated])).toEqual([{ connectionId: "con_migrated", model: "claude-opus-5-5" }]);
    expect(botSelection({ provider: undefined, model: "x" }, [{ ...later, id: SHARED_OPENROUTER, driver: "openrouter" }])).toEqual([{ connectionId: SHARED_OPENROUTER, model: "x" }]);
    expect(botSelection({ provider: "xai", model: "grok" }, [later])).toEqual([]);
    expect(botSelection({ provider: "anthropic" }, [later])).toEqual([]);
  });
});

describe("hostChoices", () => {
  it("offers any machine, each runner and the cloud computer where the driver runs", () => {
    const c = claude(ok, { hosts: ["runner", "computer"] });
    expect(hostChoices(c, [mac, { id: "run_mini", name: "Mac mini", connected: false }], "run_mac")).toEqual([
      { value: "runner:*", label: "Any of my machines" },
      { value: "runner:run_mac", label: "This Mac" },
      { value: "runner:run_mini", label: "Mac mini" },
      { value: "computer", label: "Cloud computer" },
    ]);
    expect(hostChoices(claude(ok, { hosts: ["runner"] }), [mac]).map((h) => h.value)).toEqual(["runner:*", "runner:run_mac"]);
  });

  it("keeps a removed runner it's pinned to, so the picker reads true", () => {
    expect(hostChoices(claude(ok, { hosts: ["runner"], host: "runner:run_gone" }), [mac]).at(-1)).toEqual({ value: "runner:run_gone", label: "A removed runner" });
  });
});

describe("inUseRoles", () => {
  it("names the roles from the 409, a project's once", () => {
    const label = (r: string) => ({ chat: "Chat", "code.builder": "Builder" })[r] ?? r;
    const data = { error: "in_use", roles: [{ role: "chat", projectId: null }, { role: "code.builder", projectId: "p1" }, { role: "code.builder", projectId: "p2" }] };
    expect(inUseRoles(data, label)).toEqual(["Chat", "Builder (a project)"]);
    expect(inUseRoles({}, label)).toEqual([]);
  });
});

describe("a bot's selection", () => {
  const groq = connectionView({ id: "con_groq", driver: "openai-compatible", flavor: "groq", driverId: "openai-compatible:groq" });
  const second = connectionView({ id: "con_second", driver: "anthropic", driverId: "anthropic" });
  it("wins over the provider name, a second account of one vendor included", () => {
    const sel = { connectionId: "con_second", model: "claude-opus-5-5", options: [{ id: "effort", value: "high" }] };
    expect(botSelection({ provider: "anthropic", model: "claude-opus-5-5", modelSelection: sel }, [connectionView({ id: "con_first", driver: "anthropic", driverId: "anthropic" }), second])).toEqual([sel]);
    expect(botSelection({ model: "llama-4", modelSelection: { connectionId: "con_groq", model: "llama-4" } }, [groq])).toEqual([{ connectionId: "con_groq", model: "llama-4" }]);
  });

  it("shows nothing when its connection is gone, rather than guessing", () => {
    expect(botSelection({ provider: "anthropic", model: "m", modelSelection: { connectionId: "con_gone", model: "m" } }, [second])).toEqual([]);
  });

  it("chat runs on api connections and Claude Code, not other agents yet", () => {
    expect(chatCapable(groq)).toBe(true);
    expect(chatCapable(connectionView({ driver: "claude-code", family: "agent" }))).toBe(true);
    expect(chatCapable(connectionView({ driver: "codex", family: "agent" }))).toBe(false);
  });
});

describe("a key connection signed out on purpose", () => {
  it("says signed out, not rejected", () => {
    const out = connectionView({ driver: "anthropic", driverId: "anthropic", public: {}, status: { checkedAt: NOW, installed: null, version: null, auth: "unauthenticated", error: { reason: "unauthenticated", message: "Signed out. Add a key to use it again." } } });
    expect(statusView(out, ctx())).toMatchObject({ kind: "signed_out", headline: "Signed out", action: { kind: "replace_key", label: "Add key" } });
    expect(statusView({ ...out, public: { last4: "abcd" } }, ctx())).toMatchObject({ kind: "key_rejected" });
  });
});
