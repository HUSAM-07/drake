import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeApi, reply, type FakeApi } from "../../test/fakeApi";

// models.ts caches lists per session, so each test gets a fresh copy of the module.
let m: typeof import("./models");
let server: FakeApi;
beforeEach(async () => {
  vi.resetModules();
  m = await import("./models");
  server = fakeApi().install();
});
afterEach(() => vi.restoreAllMocks());

describe("recommended models", () => {
  it("OpenRouter's list uses vendor-prefixed ids; direct providers use their own", () => {
    expect(m.recommendedFor("openrouter").every((c) => c.id.includes("/"))).toBe(true);
    expect(m.recommendedFor("anthropic").map((c) => c.id)).toContain("claude-sonnet-5-5");
    expect(m.recommendedFor("openai").every((c) => !c.id.includes("/"))).toBe(true);
  });

  it("a LiteLLM proxy recommends nothing (its names are its own)", () => {
    expect(m.recommendedFor("litellm")).toEqual([]);
  });

  it("every provider in the menu has a label, OpenRouter by default", () => {
    expect(m.PROVIDER_MENU.map((p) => p.id)).toEqual(["openrouter", "anthropic", "openai", "xai", "litellm", "claude-code"]);
    expect(m.providerLabel(null)).toBe("OpenRouter");
    expect(m.providerLabel("claude-code")).toBe("Claude plan");
  });

  it("labels a chosen model from its provider's list, else the fallback", () => {
    expect(m.choiceLabel("anthropic/claude-opus-5.5", "?")).toBe("Opus 5.5");
    expect(m.choiceLabel("claude-opus-5-5", "?", "anthropic")).toBe("Opus 5.5");
    expect(m.choiceLabel("claude-opus-5-5", "Custom")).toBe("Custom");
    expect(m.choiceLabel(null, "Default")).toBe("Default");
  });
});

describe("OpenRouter's live catalogue", () => {
  it("keeps tool-capable models without variants, and strips the vendor from names", async () => {
    server.get("https://openrouter.ai/api/v1/models", {
      data: [
        { id: "anthropic/claude-sonnet-5.5", name: "Anthropic: Claude Sonnet 5.5", supported_parameters: ["tools", "temperature"] },
        { id: "meta/llama-5:free", name: "Meta: Llama 5 (free)", supported_parameters: ["tools"] },
        { id: "acme/no-tools", name: "Acme: No Tools", supported_parameters: ["temperature"] },
      ],
    });
    expect(await m.liveModels()).toEqual([{ id: "anthropic/claude-sonnet-5.5", label: "Claude Sonnet 5.5" }]);
    await m.providerModels("openrouter");
    expect(server.requests).toHaveLength(1); // cached for the session
  });

  it("an unreachable catalogue gives an empty list and is retried next time", async () => {
    server.get("https://openrouter.ai/api/v1/models", reply(500, "nope"));
    expect(await m.liveModels()).toEqual([]);
    server.get("https://openrouter.ai/api/v1/models", { data: [{ id: "x/y", name: "Y", supported_parameters: ["tools"] }] });
    expect(await m.liveModels()).toEqual([{ id: "x/y", label: "Y" }]);
  });
});

describe("a direct provider's models", () => {
  it("come from the server with the account's key, labelled from the recommended list", async () => {
    server.get("/api/providers/:id/models", (req) => ({ models: req.params.id === "anthropic" ? ["claude-opus-5-5", "claude-3-legacy"] : [] }));
    const list = await m.providerModels("anthropic");
    expect(list[0]).toEqual({ id: "claude-opus-5-5", label: "Opus 5.5" });
    expect(list[1].id).toBe("claude-3-legacy");
    expect(server.requests.map((r) => r.path)).toEqual(["/api/providers/anthropic/models"]);
  });

  it("are cached until keys change", async () => {
    server.get("/api/providers/:id/models", { models: ["gpt-5.6-luna"] });
    await m.providerModels("openai");
    await m.providerModels("openai");
    expect(server.requests).toHaveLength(1);
    m.forgetProviderModels("openai");
    await m.providerModels("openai");
    expect(server.requests).toHaveLength(2);
  });

  it("a LiteLLM proxy's names are shown as they are", async () => {
    server.get("/api/providers/:id/models", { models: ["team-claude"] });
    expect(await m.providerModels("litellm")).toEqual([{ id: "team-claude", label: "team-claude" }]);
  });

  it("a refused key gives an empty list and isn't cached", async () => {
    server.get("/api/providers/:id/models", reply(409, { error: "not_connected" }));
    expect(await m.providerModels("xai")).toEqual([]);
    server.get("/api/providers/:id/models", { models: ["grok-4.7"] });
    expect(await m.providerModels("xai")).toEqual([{ id: "grok-4.7", label: "Grok 4.7" }]);
  });

  it("the Claude plan has no list to fetch (Claude Code's aliases)", async () => {
    expect(await m.providerModels("claude-code")).toEqual([]);
    expect(server.requests).toHaveLength(0);
  });
});
