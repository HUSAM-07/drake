// The card suggest_setup posts in the chat: a setup step the user starts with a click. The agent
// only names the step; what a click does is the app's (the Mac app runs its own recipe, after the
// person confirms; the web shows the commands).
import { isSetupRecipeId, setupRecipe, type SetupRecipeId } from "./recipes";

/** "runner" connects the machine itself; the rest install and sign in an agent CLI. */
export type SetupStep = SetupRecipeId | "runner";

export interface SetupCardData {
  kind: "setup";
  step: SetupStep;
  /** The machine it's for, by name, when the user has several. */
  machine?: string | null;
  /** Why, in the agent's words (one line). */
  reason: string;
}

export const isSetupStep = (s: unknown): s is SetupStep => s === "runner" || isSetupRecipeId(s);

export const isSetupCardData = (d: unknown): d is SetupCardData => !!d && typeof d === "object" && (d as { kind?: unknown }).kind === "setup" && isSetupStep((d as { step?: unknown }).step);

/** The card's title: "Connect this computer", "Set up Codex". */
export const setupStepTitle = (step: SetupStep) => (step === "runner" ? "Connect a computer to shipwith" : `Set up ${setupRecipe(step)!.label}`);
