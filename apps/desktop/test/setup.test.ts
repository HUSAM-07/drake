import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { SetupProbe } from "@shipwith/core";
import { confirmLines } from "@shipwith/core";
import { debouncedSave, loadSetupState, setupLabel } from "../src/setup";

const probe = (installed: string[], signedIn: string[] = []) => async (id: string): Promise<SetupProbe> => ({ installed: installed.includes(id), version: null, auth: signedIn.includes(id) ? "authenticated" : "unauthenticated" });

describe("setup confirmation", () => {
  it("says what installs from where, and what only signs in", async () => {
    const lines = await confirmLines(["claude-code", "codex", "cursor"], { has: async (t) => t === "npm", probe: probe(["codex"]) });
    expect(lines[0]).toBe("Claude Code: installs from npm package @anthropic-ai/claude-code:\n    npm install -g @anthropic-ai/claude-code\n  then opens its sign-in in Terminal, for your Claude account.");
    expect(lines[1]).toBe("Codex: already installed. Opens its sign-in (codex login) in Terminal, for your ChatGPT account.");
    expect(lines[2]).toBe("Cursor: can't install here (curl needed).");
  });
});

describe("setup state file", () => {
  it("saves debounced and loads back; garbage loads as nothing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sw-setup-"));
    const file = join(dir, "setup.json");
    expect(loadSetupState(file)).toBeNull();
    const save = debouncedSave(file, 10);
    save({ steps: [] });
    save({ steps: [{ id: "codex", phase: "done", attempts: 1, log: [], updatedAt: 1 }] });
    await new Promise((r) => setTimeout(r, 30));
    expect(loadSetupState(file)?.steps[0].phase).toBe("done");
    expect(JSON.parse(readFileSync(file, "utf8")).steps).toHaveLength(1);
  });
});

describe("menu bar setup line", () => {
  it("shows the step under way, or the sign-in it waits for", () => {
    expect(setupLabel({ steps: [{ id: "codex", phase: "installing", attempts: 1, log: [], updatedAt: 0 }] })).toBe("Setting up Codex…");
    expect(setupLabel({ steps: [{ id: "claude-code", phase: "signing-in", attempts: 1, log: [], updatedAt: 0 }] })).toBe("Waiting for Claude Code sign-in…");
    expect(setupLabel({ steps: [{ id: "codex", phase: "done", attempts: 1, log: [], updatedAt: 0 }] })).toBeNull();
  });
});
