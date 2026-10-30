// The runtime layer's shared vocabulary: Driver → Connection → Session (docs/plans/next-phase/
// 01-runtimes.md). A driver is code (one per integration kind), a connection is data (one per
// account and config, routed by id), a session is one live conversation on a connection.
//
// Two families: "api" drivers implement `LLM` (a key and an HTTP API), "agent" drivers implement
// `AgentDriver` (a CLI on the user's machine or Computer). The shipwith harness is an agent driver
// that runs on any api connection.
import type { Usage } from "../types";

export type DriverFamily = "api" | "agent";
/** Where a connection's work may run: our Worker, the user's runner, or their cloud Computer. */
export type HostKind = "server" | "runner" | "computer";
/** Never guess "signed in": unknown is a state of its own. */
export type AuthState = "authenticated" | "unauthenticated" | "unknown";

export interface UsageWindow {
  id: string;
  kind: "session" | "weekly" | "monthly" | "budget" | "other";
  label: string;
  usedPercent: number;
  resetsAt?: number;
}

export interface UsageLimits {
  checkedAt: number;
  windows: UsageWindow[];
  unavailable?: { reason: "unsupported" | "probeFailed"; message?: string };
}

export type FailureReason = "usage_limit" | "unauthenticated" | "provider_error" | "transport_error" | "permission_error" | "validation_error" | "not_installed" | "unknown";

export interface RunFailure {
  reason: FailureReason;
  /** Already redacted. */
  message: string;
  /** usage_limit: when the vendor says the window resets (ms). */
  resetAt?: number;
  retryable: boolean;
}

export interface ConnectionStatus {
  checkedAt: number;
  /** Agent drivers: the CLI was found. API drivers: null. */
  installed: boolean | null;
  version: string | null;
  auth: AuthState;
  /** Shown redacted by default. */
  account?: { email?: string; plan?: string; org?: string } | null;
  advisory?: { kind: "update" | "limited" | "unsupported" | "broken"; message: string; command?: string } | null;
  usage?: UsageLimits | null;
  /** How many models it offers; the list is served separately. */
  models?: number;
  error?: { reason: FailureReason; message: string } | null;
}

// ---------------------------------------------------------------- capabilities (D3)

export type RuntimeMode = "plan" | "ask" | "auto-edits" | "auto" | "full";

/** Trimmed from T3 Code's twelve groups to six. A capability declared on that fails at runtime is a bug. */
export interface Capabilities {
  turns: { interrupt: boolean; steer: "native" | "restart" | "none"; queue: boolean };
  sessions: { resume: boolean; modelSwitchInSession: boolean; fork: boolean };
  /** `modes`: the permission modes the agent enforces natively (never faked by auto-answering). */
  approvals: { structured: boolean; modes: RuntimeMode[] };
  planning: { planMode: boolean; emitsPlan: boolean; questions: boolean };
  context: { systemPrompt: "append" | "replace" | "none"; mcpTools: boolean; images: boolean };
  streaming: { text: boolean; reasoning: boolean; toolOutput: boolean };
}

// ---------------------------------------------------------------- models

export type OptionDescriptor =
  | {
      id: string;
      kind: "select";
      label: string;
      options: { id: string; label: string; default?: boolean }[];
      /** Values applied by rewriting the prompt (e.g. "ultrathink") rather than a wire field. */
      promptInjected?: string[];
    }
  | { id: string; kind: "boolean"; label: string; default: boolean };

export type ModelTier = "frontier" | "strong" | "fast";

export interface Model {
  /** What we send to the driver; never the sentinel "default". */
  id: string;
  label: string;
  vendor: string;
  tier: ModelTier;
  contextWindow?: number;
  vision?: boolean;
  options?: OptionDescriptor[];
  status?: "current" | "legacy" | "update_required";
  minCliVersion?: string;
  /** API-equivalent prices in USD per million tokens, for estimates. */
  price?: { inPerM: number; outPerM: number; cachedInPerM?: number };
}

export interface ModelSelection {
  connectionId: string;
  model: string;
  options?: { id: string; value: string | boolean }[];
}

// ---------------------------------------------------------------- streaming (LLM.stream)

export type ChatDelta =
  | { type: "text"; text: string }
  | { type: "reasoning"; text: string }
  | { type: "tool_call"; index: number; id?: string; name?: string; argsDelta?: string }
  | { type: "usage"; usage: Usage }
  | { type: "done"; finishReason: string; model?: string };

// ---------------------------------------------------------------- sign-in flows (§7)

export type AuthInteraction =
  | { kind: "browser"; url: string; acceptsCallbackPaste?: boolean }
  | { kind: "device_code"; url: string; code: string }
  /** A PTY on the runner or Computer; the Mac app opens it locally. */
  | { kind: "terminal"; command: string; sessionId: string }
  | { kind: "credentials"; fields: { id: string; label: string; secret: boolean; placeholder?: string }[] };

export type AuthPhase = "starting" | "waiting" | "verifying" | "succeeded" | "failed" | "cancelled";

export interface AuthFlow {
  id: string;
  connectionId: string;
  phase: AuthPhase;
  interaction?: AuthInteraction;
  message?: string;
  expiresAt: number;
}

// ---------------------------------------------------------------- runner probes (protocol v4)

/** What a runner reports about one agent on its machine. `id` is `driver` or `driver:flavor`. */
export interface AgentProbe {
  id: string;
  installed: boolean;
  version: string | null;
  auth: AuthState;
  account?: { email?: string; plan?: string; org?: string } | null;
  usage?: UsageLimits | null;
  models?: Model[];
}
