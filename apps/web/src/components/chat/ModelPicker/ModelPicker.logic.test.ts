import type { Model, OptionDescriptor } from "@shipwith/core";
import { describe, expect, it } from "vitest";
import { connectionView } from "../../../../test/fixtures";
import type { StatusView } from "../../../lib/connections.logic";
import { FAVORITES, favoriteKey, initialTab, LOCKED, moveActive, pick, pickerRows, railItems, setTrait, shortcutRows, toggleFavorite, traitPhrase, traitValue, type PickerSource } from "./ModelPicker.logic";

const ok: StatusView = { kind: "ok", tone: "quiet", headline: "Connected", detail: "", action: null };
const signedOut: StatusView = { kind: "signed_out", tone: "error", headline: "Signed out", detail: "", action: { kind: "sign_in", label: "Sign in" } };
const limited: StatusView = { kind: "limited", tone: "warn", headline: "Limited until 3:40 pm", detail: "", action: null };

const effort: OptionDescriptor = { id: "effort", kind: "select", label: "Effort", options: [{ id: "low", label: "Low" }, { id: "medium", label: "Medium", default: true }, { id: "high", label: "High" }] };
const fast: OptionDescriptor = { id: "fastMode", kind: "boolean", label: "Fast mode", default: false };
const m = (id: string, label: string, tier: Model["tier"] = "strong", over: Partial<Model> = {}): Model => ({ id, label, vendor: "anthropic", tier, ...over });

const claude = connectionView({ id: "con_claude", label: "Claude · work", driver: "claude-code", driverId: "claude-code", family: "agent" });
const router = connectionView({ id: "con_or", label: "OpenRouter", family: "api" });
const groq = connectionView({ id: "con_groq", label: "Groq", driver: "openai-compatible", flavor: "groq", driverId: "openai-compatible:groq", family: "api" });

const sources = (over: Partial<Record<string, Partial<PickerSource>>> = {}): PickerSource[] => [
  { conn: claude, status: ok, models: [m("opus", "Opus 5.5", "frontier", { options: [effort, fast] }), m("sonnet", "Sonnet 5.5"), m("haiku", "Haiku 5.5", "fast", { status: "update_required" })], ...over.claude },
  { conn: router, status: ok, models: [m("anthropic/claude-sonnet-5.5", "Sonnet 5.5"), m("openai/gpt-5.6-sol", "GPT-5.6 Sol", "frontier")], ...over.router },
  { conn: groq, status: ok, models: [m("llama-4", "Llama 4")], unusable: "Chat doesn't run on Groq yet", ...over.groq },
];

describe("rail", () => {
  it("puts Favorites first only when there are some, and marks connections that aren't ready", () => {
    expect(railItems(sources(), []).map((r) => r.id)).toEqual(["con_claude", "con_or", "con_groq"]);
    const rail = railItems(sources({ claude: { status: signedOut } }), ["con_or|x"]);
    expect(rail.map((r) => [r.id, r.ready])).toEqual([
      [FAVORITES, true],
      ["con_claude", false],
      ["con_or", true],
      ["con_groq", false],
    ]);
  });

  it("opens on the current selection's connection, else the first ready one", () => {
    expect(initialTab(sources(), [{ connectionId: "con_or", model: "x" }], [])).toBe("con_or");
    expect(initialTab(sources({ claude: { status: signedOut } }), [], [])).toBe("con_or");
  });
});

describe("rows", () => {
  const ctx = { favorites: [] as string[], selected: [{ connectionId: "con_claude", model: "opus" }] };

  it("lists a connection's models and says why some can't be picked", () => {
    const rows = pickerRows(sources(), "con_claude", "", ctx);
    expect(rows.map((r) => [r.model.label, r.selected, r.disabled, r.badges])).toEqual([
      ["Opus 5.5", true, null, []],
      ["Sonnet 5.5", false, null, []],
      ["Haiku 5.5", false, "Update Claude · work to use this model", ["Update required"]],
    ]);
    expect(pickerRows(sources({ claude: { status: signedOut } }), "con_claude", "", ctx)[0].disabled).toBe("Signed out");
    expect(pickerRows(sources(), "con_groq", "", ctx)[0].disabled).toBe("Chat doesn't run on Groq yet");
  });

  it("keeps a limited connection pickable, badged", () => {
    const row = pickerRows(sources({ claude: { status: limited } }), "con_claude", "", ctx)[0];
    expect(row).toMatchObject({ disabled: null, badges: ["Limited"] });
  });

  it("mixes connections when searching, pickable ones first, with the connection on a second line", () => {
    const rows = pickerRows(sources(), "con_claude", "sonnet", ctx);
    expect(rows.map((r) => [r.model.id, r.sub])).toEqual([
      ["sonnet", "Claude · work"],
      ["anthropic/claude-sonnet-5.5", "OpenRouter"],
    ]);
  });

  it("lists favorites across connections, even before their models load", () => {
    const favorites = [favoriteKey("con_or", "openai/gpt-5.6-sol"), favoriteKey("con_claude", "opus"), favoriteKey("con_gone", "x")];
    const rows = pickerRows(sources({ claude: { models: null } }), FAVORITES, "", { ...ctx, favorites });
    expect(rows.map((r) => [r.connectionId, r.model.id, r.favorite, r.sub])).toEqual([
      ["con_or", "openai/gpt-5.6-sol", true, "OpenRouter"],
      ["con_claude", "opus", true, "Claude · work"],
    ]);
  });

  it("leaves out hidden models unless they're the selection", () => {
    const hidden = [favoriteKey("con_claude", "sonnet"), favoriteKey("con_claude", "opus")];
    expect(pickerRows(sources(), "con_claude", "", { ...ctx, hidden }).map((r) => r.model.id)).toEqual(["opus", "haiku"]);
    expect(pickerRows(sources(), "con_claude", "sonnet", { ...ctx, hidden }).map((r) => r.model.id)).toEqual(["anthropic/claude-sonnet-5.5"]);
  });

  it("locks to connections that can continue the session", () => {
    const rows = pickerRows(sources(), "con_or", "", { ...ctx, lockKey: "agent:con_claude" });
    expect(rows.every((r) => r.disabled === LOCKED)).toBe(true);
    expect(pickerRows(sources(), "con_claude", "", { ...ctx, lockKey: "agent:con_claude" })[0].disabled).toBeNull();
  });
});

describe("picking", () => {
  const a = { connectionId: "con_claude", model: { id: "opus" } as Model };
  const b = { connectionId: "con_or", model: { id: "openai/gpt-5.6-sol" } as Model };

  it("replaces on a plain pick, keeping the options of the same model", () => {
    const cur = [{ connectionId: "con_claude", model: "opus", options: [{ id: "effort", value: "high" }] }];
    expect(pick(cur, a, false)).toEqual(cur);
    expect(pick(cur, b, false)).toEqual([{ connectionId: "con_or", model: "openai/gpt-5.6-sol" }]);
  });

  it("toggles with Shift, never to nothing", () => {
    const one = pick([], a, true);
    const two = pick(one, b, true);
    expect(two.map((s) => s.model)).toEqual(["opus", "openai/gpt-5.6-sol"]);
    expect(pick(two, a, true).map((s) => s.model)).toEqual(["openai/gpt-5.6-sol"]);
    expect(pick(one, a, true)).toEqual(one);
  });

  it("moves over disabled rows, wrapping, and numbers the first nine pickable ones", () => {
    const rows = pickerRows(sources(), "con_claude", "", { favorites: [], selected: [] });
    expect(moveActive(rows, -1, 1)).toBe(0);
    expect(moveActive(rows, 1, 1)).toBe(0); // Haiku (2) is disabled
    expect(moveActive(rows, 0, -1)).toBe(1);
    expect([...shortcutRows(rows).values()]).toEqual([1, 2]);
  });

  it("toggles favorites", () => {
    expect(toggleFavorite(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleFavorite(["a", "b"], "a")).toEqual(["b"]);
  });
});

describe("traits", () => {
  const opus = { label: "Opus 5.5", options: [effort, fast] };

  it("reads as one phrase, saying nothing for defaults", () => {
    expect(traitPhrase(opus, undefined)).toBe("Opus 5.5");
    expect(traitPhrase(opus, [{ id: "effort", value: "high" }, { id: "fastMode", value: true }])).toBe("Opus 5.5 · High ⚡");
    expect(traitPhrase(opus, [{ id: "effort", value: "bogus" }])).toBe("Opus 5.5");
  });

  it("treats Provider default as a choice of its own", () => {
    expect(traitValue(effort, undefined)).toBe("default");
    const set = setTrait(undefined, "effort", "low");
    expect(set).toEqual([{ id: "effort", value: "low" }]);
    expect(traitValue(effort, set)).toBe("low");
    expect(setTrait(set, "effort", "default")).toBeUndefined();
  });
});
