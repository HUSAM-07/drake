// What each row of "Set up this Mac" says, from two sources: what the runner last reported about
// the CLI (installed, signed in) and what the app's setup engine is doing with it right now.
import { SETUP_RECIPES, setupRecipe, type AgentProbe, type SetupRecipeId, type SetupState, type SetupStep, type SetupStepState } from "@shipwith/core";

export type RowTone = "ok" | "busy" | "warn" | "idle";

export interface SetupRow {
  id: SetupRecipeId;
  label: string;
  blurb: string;
  status: string;
  tone: RowTone;
  /** The button: install and sign in, sign in only, or none (done, or under way). */
  action: "set-up" | "sign-in" | "retry" | null;
  step: SetupStepState | null;
}

const UNDER_WAY: SetupStepState["phase"][] = ["queued", "checking", "installing", "retrying", "signing-in"];

export function setupRow(id: SetupRecipeId, probe: AgentProbe | undefined, step: SetupStepState | null, now = Date.now()): SetupRow {
  const r = setupRecipe(id)!;
  const base = { id, label: r.label, blurb: r.blurb, step };
  if (step && UNDER_WAY.includes(step.phase)) {
    const status =
      step.phase === "queued"
        ? "Waiting its turn…"
        : step.phase === "checking"
          ? "Checking…"
          : step.phase === "installing"
            ? `Installing${step.source ? ` from ${step.source}` : ""}…`
            : step.phase === "retrying"
              ? `Network trouble. Trying again${step.retryAt ? ` in ${Math.max(1, Math.round((step.retryAt - now) / 1000))} s` : ""}…`
              : `Finish signing in to your ${r.account} account in Terminal.`;
    return { ...base, status, tone: "busy", action: null };
  }
  // A step that just finished is newer than the runner's report until the runner restarts.
  if (step?.phase === "done" && (!probe || !probe.installed || probe.auth !== "authenticated")) return { ...base, status: "Ready", tone: "ok", action: null };
  if (step?.phase === "failed" && step.error !== "Stopped." && !(probe?.installed && probe.auth === "authenticated")) return { ...base, status: step.error ?? "Setup failed.", tone: "warn", action: "retry" };
  if (step?.phase === "needs-sign-in" && probe?.auth !== "authenticated") return { ...base, status: `Not signed in to ${r.account} yet.`, tone: "warn", action: "sign-in" };
  if (!probe?.installed) return { ...base, status: "Not installed", tone: "idle", action: "set-up" };
  if (probe.auth === "authenticated") return { ...base, status: `Ready${probe.version ? ` · ${probe.version}` : ""}`, tone: "ok", action: null };
  return { ...base, status: probe.auth === "unauthenticated" ? "Signed out" : "Installed", tone: "warn", action: r.login ? "sign-in" : null };
}

/** Every recipe as a row, Claude Code first (the one most people want), in the recipes' order. */
export function setupRows(agents: AgentProbe[] | undefined, state: SetupState | null, now = Date.now()): SetupRow[] {
  const byId = new Map((agents ?? []).map((a) => [a.id, a]));
  return SETUP_RECIPES.map((r) => setupRow(r.id, byId.get(r.id), state?.steps.find((s) => s.id === r.id) ?? null, now));
}

/** The commands to run by hand for a step, where the app can't run it (a browser, an older app). */
export function setupCommands(step: SetupStep): string[] {
  return [step === "runner" ? "npx shipwith@latest runner" : `npx shipwith@latest setup ${step}`];
}

/** The same, the long way: the vendor's own install and sign-in, for people who'd rather. */
export function manualCommands(step: SetupRecipeId): string[] {
  const r = setupRecipe(step)!;
  return [r.install[0].script, ...(r.login ? [r.login] : [])];
}
