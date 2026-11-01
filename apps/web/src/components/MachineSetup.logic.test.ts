import { describe, expect, it } from "vitest";
import type { AgentProbe, SetupStepState } from "@shipwith/core";
import { manualCommands, setupCommands, setupRow, setupRows } from "./MachineSetup.logic";

const probe = (p: Partial<AgentProbe>): AgentProbe => ({ id: "codex", installed: true, version: "0.5.0", auth: "authenticated", ...p });
const step = (p: Partial<SetupStepState>): SetupStepState => ({ id: "codex", phase: "done", attempts: 1, log: [], updatedAt: 0, ...p });

describe("setup rows", () => {
  it("from the runner's report alone", () => {
    expect(setupRow("codex", undefined, null)).toMatchObject({ status: "Not installed", action: "set-up", tone: "idle" });
    expect(setupRow("codex", probe({}), null)).toMatchObject({ status: "Ready · 0.5.0", action: null, tone: "ok" });
    expect(setupRow("codex", probe({ auth: "unauthenticated" }), null)).toMatchObject({ status: "Signed out", action: "sign-in", tone: "warn" });
  });

  it("while the app is setting it up", () => {
    expect(setupRow("codex", undefined, step({ phase: "installing", source: "npm package @openai/codex" }))).toMatchObject({ status: "Installing from npm package @openai/codex…", tone: "busy", action: null });
    expect(setupRow("codex", undefined, step({ phase: "retrying", retryAt: 31_000 }), 1_000).status).toBe("Network trouble. Trying again in 30 s…");
    expect(setupRow("claude-code", undefined, step({ id: "claude-code", phase: "signing-in" })).status).toBe("Finish signing in to your Claude account in Terminal.");
  });

  it("a finished step is believed until the runner reports, and a failure offers a retry", () => {
    expect(setupRow("codex", undefined, step({ phase: "done" }))).toMatchObject({ status: "Ready", tone: "ok" });
    expect(setupRow("codex", undefined, step({ phase: "failed", error: "npm can't write…" }))).toMatchObject({ status: "npm can't write…", action: "retry", tone: "warn" });
    // Fixed since (the runner says it's signed in): the old failure is gone.
    expect(setupRow("codex", probe({}), step({ phase: "failed", error: "x" }))).toMatchObject({ tone: "ok" });
    // Stopped by the person: back to the plain state.
    expect(setupRow("codex", undefined, step({ phase: "failed", error: "Stopped." }))).toMatchObject({ action: "set-up" });
    expect(setupRow("codex", probe({ auth: "unauthenticated" }), step({ phase: "needs-sign-in" }))).toMatchObject({ action: "sign-in", status: "Not signed in to ChatGPT yet." });
  });

  it("lists every CLI, Claude Code first", () => {
    const rows = setupRows([probe({ id: "claude-code" })], null);
    expect(rows[0]).toMatchObject({ id: "claude-code", tone: "ok" });
    expect(rows).toHaveLength(7);
  });

  it("commands for where the app can't run them", () => {
    expect(setupCommands("runner")).toEqual(["npx shipwith@latest runner"]);
    expect(setupCommands("codex")).toEqual(["npx shipwith@latest setup codex"]);
    expect(manualCommands("claude-code")).toEqual(["curl -fsSL https://claude.ai/install.sh | bash", "claude auth login"]);
  });
});
