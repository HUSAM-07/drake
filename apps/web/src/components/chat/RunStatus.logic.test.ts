import { describe, expect, it } from "vitest";
import { connectionView } from "../../../test/fixtures";
import { failoverNotice } from "./RunStatus.logic";

const claude = connectionView({
  id: "con_claude",
  label: "Claude · work",
  status: { checkedAt: 0, installed: true, version: "2.3.0", auth: "authenticated", usage: { checkedAt: 0, windows: [{ id: "5h", kind: "session", label: "5-hour window", usedPercent: 100 }] } },
});
const router = connectionView({ id: "con_or", label: "OpenRouter" });
const models = (id: string) => (id === "con_or" ? [{ id: "anthropic/claude-sonnet-5.5", label: "Sonnet 5.5", vendor: "anthropic", tier: "strong" as const }] : null);

describe("failover notice", () => {
  it("names the window, the next connection and its model", () => {
    const f = { from: { connectionId: "con_claude", model: "opus" }, to: { connectionId: "con_or", model: "anthropic/claude-sonnet-5.5" }, failure: { reason: "usage_limit" as const, message: "", retryable: false } };
    expect(failoverNotice(f, [claude, router], models)).toBe("Hit Claude · work's 5-hour limit · continued on OpenRouter · Sonnet 5.5");
  });

  it("says when a sign-out moved it, and when nothing was left", () => {
    const f = { from: { connectionId: "con_claude", model: "opus" }, to: null, failure: { reason: "unauthenticated" as const, message: "", retryable: false } };
    expect(failoverNotice(f, [claude], models)).toBe("Claude · work is signed out · no fallback left");
  });

  it("falls back to ids for what it doesn't know", () => {
    const f = { from: { connectionId: "con_gone", model: "x" }, to: { connectionId: "con_claude", model: "sonnet" }, failure: { reason: "usage_limit" as const, message: "", retryable: false } };
    expect(failoverNotice(f, [claude], models)).toMatch(/^Hit a connection's usage limit · continued on Claude · work · /);
  });
});
