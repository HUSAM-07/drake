import { describe, expect, it } from "vitest";
import { addLink, modelForRole, moveLink, policyText, removeLink, replaceLink, sameChain, skipLabel, chainUsing } from "./roles.logic";

const a = { connectionId: "con_a", model: "opus" };
const b = { connectionId: "con_b", model: "anthropic/claude-sonnet-5.5" };
const c = { connectionId: "con_c", model: "gpt-5.6-terra" };

describe("chains", () => {
  it("moves, removes and replaces links", () => {
    expect(moveLink([a, b, c], 2, 0)).toEqual([c, a, b]);
    expect(moveLink([a, b, c], 0, 5)).toEqual([b, c, a]);
    expect(moveLink([a, b], 3, 0)).toEqual([a, b]);
    expect(removeLink([a, b, c], 1)).toEqual([a, c]);
    expect(replaceLink([a, b], 1, c)).toEqual([a, c]);
  });

  it("doesn't add the same link twice", () => {
    expect(addLink([a], { ...a })).toEqual([a]);
    expect(addLink([a], b)).toEqual([a, b]);
  });

  it("compares chains with their options", () => {
    expect(sameChain([a, b], [{ ...a }, { ...b }])).toBe(true);
    expect(sameChain([a], [{ ...a, options: [{ id: "effort", value: "high" }] }])).toBe(false);
    expect(sameChain([a, b], [b, a])).toBe(false);
  });
});

describe("words", () => {
  it("says why a link is skipped", () => {
    expect(skipLabel({ skip: null }, 0)).toBeNull();
    expect(skipLabel({ skip: "signed_out" }, 0)).toBe("Signed out");
    expect(skipLabel({ skip: "cooldown" }, 0)).toBe("Limited");
    expect(skipLabel({ skip: "cooldown", until: Date.UTC(2026, 9, 31, 15, 40) }, Date.UTC(2026, 9, 31, 12))).toMatch(/^Limited until /);
  });

  it("states the usage-limit policy", () => {
    expect(policyText({ onUsageLimit: "failover", maxWaitMin: 60 })).toBe("Fail over to the next link");
    expect(policyText({ onUsageLimit: "wait", maxWaitMin: 30 })).toBe("Wait up to 30 min, then fail over");
  });
});

describe("use it for", () => {
  const models = [
    { id: "haiku", label: "Haiku", vendor: "anthropic", tier: "fast" as const },
    { id: "old-opus", label: "Opus 3", vendor: "anthropic", tier: "frontier" as const, status: "legacy" as const },
    { id: "sonnet", label: "Sonnet", vendor: "anthropic", tier: "strong" as const },
    { id: "opus", label: "Opus", vendor: "anthropic", tier: "frontier" as const },
  ];

  it("takes the tier each role wants, skipping legacy models", () => {
    expect(modelForRole("spec.writer", models)).toBe("opus");
    expect(modelForRole("code.builder", models)).toBe("sonnet");
    expect(modelForRole("background", models)).toBe("haiku");
    expect(modelForRole("chat", [])).toBeNull();
  });

  it("puts the connection first, or takes it out", () => {
    expect(chainUsing([a, b], "con_b", "opus", true)).toEqual([{ connectionId: "con_b", model: "opus" }, a]);
    expect(chainUsing([a, b], "con_a", null, false)).toEqual([b]);
  });
});
