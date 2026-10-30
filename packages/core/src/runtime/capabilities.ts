// What a driver can do, and the one declared fallback for each thing it can't. The pipeline asks
// these instead of `if (driver === …)`, and implements each fallback once, never per driver.
import type { Capabilities, RuntimeMode } from "./types";

/** The capabilities the pipeline may need, and what it does when a driver lacks one. */
export type CapabilityNeed = "steer" | "resume" | "structuredApprovals" | "planMode" | "mcpTools" | "images";

export type Fallback =
  /** The driver does it natively. */
  | { kind: "native" }
  /** steer: interrupt, then a new turn with the note prepended. */
  | { kind: "restart" }
  /** steer: wait for the turn to end, then send the note. */
  | { kind: "queue" }
  /** resume: a new session with a handoff (runtime/handoff.ts). */
  | { kind: "handoff" }
  /** approvals: run under the most restrictive mode the agent enforces; no approval UI. */
  | { kind: "restrict"; mode: RuntimeMode | null }
  /** plan mode: a read-only prompt contract, and a host that denies writes. */
  | { kind: "read_only_host" }
  /** mcp tools / images: not available for this driver. */
  | { kind: "unavailable"; message: string }
  /** images: attachments become file paths in the prompt. */
  | { kind: "file_paths" };

/** Most restrictive first. */
const MODE_ORDER: RuntimeMode[] = ["plan", "ask", "auto-edits", "auto", "full"];

/** How the pipeline gets `need` from a driver with these capabilities. */
export function fallbackFor(caps: Capabilities, need: CapabilityNeed): Fallback {
  switch (need) {
    case "steer":
      if (caps.turns.steer === "native") return { kind: "native" };
      if (caps.turns.steer === "restart" || caps.turns.interrupt) return { kind: "restart" };
      return { kind: "queue" };
    case "resume":
      return caps.sessions.resume ? { kind: "native" } : { kind: "handoff" };
    case "structuredApprovals":
      if (caps.approvals.structured) return { kind: "native" };
      return { kind: "restrict", mode: MODE_ORDER.find((m) => caps.approvals.modes.includes(m)) ?? null };
    case "planMode":
      return caps.planning.planMode ? { kind: "native" } : { kind: "read_only_host" };
    case "mcpTools":
      return caps.context.mcpTools ? { kind: "native" } : { kind: "unavailable", message: "This agent can't call shipwith's tools, so chat on a plan isn't available for it." };
    case "images":
      return caps.context.images ? { kind: "native" } : { kind: "file_paths" };
  }
}

/** Capabilities for an api driver run by the shipwith harness (our own tool loop). */
export const HARNESS_CAPABILITIES: Capabilities = {
  turns: { interrupt: true, steer: "restart", queue: true },
  sessions: { resume: false, modelSwitchInSession: true, fork: false },
  approvals: { structured: false, modes: ["plan", "auto"] },
  planning: { planMode: true, emitsPlan: false, questions: false },
  context: { systemPrompt: "replace", mcpTools: false, images: false },
  streaming: { text: true, reasoning: false, toolOutput: true },
};
