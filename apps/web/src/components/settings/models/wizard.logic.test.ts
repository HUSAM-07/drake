import { describe, expect, it } from "vitest";
import { canOpen, defaultLabel, filterSources, needsUrl, SOURCES } from "./wizard.logic";

const by = (id: string) => SOURCES.find((s) => s.driverId === id)!;

describe("sources", () => {
  it("shows local models only in the Mac app", () => {
    expect(filterSources("", { desktop: false }).map((g) => g.group.id)).toEqual(["subscription", "key"]);
    expect(filterSources("", { desktop: true }).map((g) => g.group.id)).toEqual(["subscription", "key", "local"]);
  });

  it("searches all groups by name, need and keyword", () => {
    const hits = (q: string) => filterSources(q, { desktop: true }).flatMap((g) => g.sources.map((s) => s.driverId));
    expect(hits("claude")).toEqual(["claude-code", "anthropic"]);
    expect(hits("grok")).toEqual(["acp:grok", "openai-compatible:xai"]);
    expect(hits("local llama")).toEqual(["openai-compatible:ollama"]);
    expect(hits("nothing like this")).toEqual([]);
  });

  it("covers the spec's list", () => {
    expect(SOURCES.filter((s) => s.group === "subscription").map((s) => s.label)).toEqual(["Claude", "ChatGPT", "Cursor", "Gemini", "Grok", "OpenCode"]);
    expect(SOURCES.filter((s) => s.group === "key")).toHaveLength(13);
    expect(by("openrouter").oneClick).toBe(true);
    expect(needsUrl(by("openai-compatible:litellm"))).toBe(true);
    expect(needsUrl(by("openai-compatible:groq"))).toBe(false);
  });
});

describe("labels", () => {
  it("prefills a label that isn't taken", () => {
    expect(defaultLabel(by("claude-code"), [])).toBe("Claude · personal");
    expect(defaultLabel(by("claude-code"), ["Claude · personal", "Claude · 2"])).toBe("Claude · 3");
  });
});

describe("steps", () => {
  it("opens a step once the ones before it are done, and locks the first two after creating", () => {
    const none = { source: null, connectionId: null };
    const picked = { source: by("anthropic"), connectionId: null };
    const made = { source: by("anthropic"), connectionId: "con_1" };
    expect([canOpen("source", none), canOpen("account", none), canOpen("check", none)]).toEqual([true, false, false]);
    expect([canOpen("source", picked), canOpen("account", picked), canOpen("check", picked)]).toEqual([true, true, false]);
    expect([canOpen("source", made), canOpen("account", made), canOpen("check", made)]).toEqual([false, false, true]);
  });
});
