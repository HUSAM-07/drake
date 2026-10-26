import { describe, expect, it } from "vitest";
import { parseSpecEdit, specEditMessages } from "../src";

const base = { spec: "# Spec\n\nA toggle in the header.", instruction: "Make it shorter", title: "Dark mode", repo: "acme/todo" };

describe("spec edits", () => {
  it("asks for just the passage when there's a selection, and the whole spec otherwise", () => {
    const sel = specEditMessages({ ...base, selection: { text: "A toggle in the header." } });
    expect(sel[1].content).toContain("<selection>\nA toggle in the header.\n</selection>");
    expect(sel[1].content).toContain('"replacement"');
    const whole = specEditMessages({ ...base, selection: null });
    expect(whole[1].content).not.toContain("<selection>");
    expect(whole[1].content).toContain('"spec"');
  });

  it("reads a selection rewrite, fenced or not", () => {
    expect(parseSpecEdit('{"replacement":"A header toggle.","note":"Shorter."}', true)).toEqual({ mode: "selection", replacement: "A header toggle.", note: "Shorter." });
    expect(parseSpecEdit('Sure:\n```json\n{"replacement":"x"}\n```', true)).toEqual({ mode: "selection", replacement: "x", note: "" });
  });

  it("reads a whole revision, and refuses an empty one", () => {
    expect(parseSpecEdit('{"spec":"# Spec\\n\\nNew.","note":"Rewrote it."}', false)).toEqual({ mode: "document", spec: "# Spec\n\nNew.", note: "Rewrote it." });
    expect(parseSpecEdit('{"spec":"   "}', false)).toBeNull();
  });

  it("refuses answers of the wrong shape", () => {
    expect(parseSpecEdit("I can't do that.", true)).toBeNull();
    expect(parseSpecEdit('{"spec":"# Spec"}', true)).toBeNull();
    expect(parseSpecEdit('{"replacement":"x"}', false)).toBeNull();
    expect(parseSpecEdit('{"replacement":42}', true)).toBeNull();
  });

  it("caps what it keeps", () => {
    const r = parseSpecEdit(JSON.stringify({ replacement: "x".repeat(200_000), note: "n".repeat(2000) }), true);
    expect(r?.mode === "selection" && r.replacement.length).toBe(100_000);
    expect(r?.note.length).toBe(500);
  });
});
