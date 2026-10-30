// Sign-in flows: every sign-in, whatever the vendor, is one AuthFlow rendered by one component
// (T3 Code provider-core auth.ts). The server owns the state; this is the pure part: which
// interaction a driver uses and which phase changes are allowed.
import { FLAVORS, isFlavor } from "./flavors";
import { splitDriverId } from "./ids";
import type { AuthFlow, AuthInteraction, AuthPhase } from "./types";

export const AUTH_FLOW_TTL_MS = 5 * 60_000;

const NEXT: Record<AuthPhase, AuthPhase[]> = {
  starting: ["waiting", "failed", "cancelled"],
  waiting: ["verifying", "failed", "cancelled"],
  // A failed check goes back to waiting (fix the key and try again).
  verifying: ["succeeded", "failed", "waiting", "cancelled"],
  succeeded: [],
  failed: [],
  cancelled: [],
};

export const isTerminalPhase = (p: AuthPhase) => NEXT[p].length === 0;

/** The flow moved to `phase`, or the same flow when that move isn't allowed (or it expired). */
export function advanceFlow(flow: AuthFlow, phase: AuthPhase, now: number, patch: Partial<Pick<AuthFlow, "message" | "interaction">> = {}): AuthFlow {
  if (!isTerminalPhase(flow.phase) && now > flow.expiresAt) return { ...flow, phase: "failed", message: "This sign-in expired. Start again." };
  if (!NEXT[flow.phase].includes(phase)) return flow;
  return { ...flow, ...patch, phase };
}

/** The credentials form for an api driver (a key, plus the server's URL where the flavor has none). */
export function credentialFields(driverId: string): Extract<AuthInteraction, { kind: "credentials" }>["fields"] {
  const { driver, flavor } = splitDriverId(driverId);
  const f = driver === "openai-compatible" && isFlavor(flavor) ? FLAVORS[flavor] : null;
  const hint = driver === "anthropic" ? "sk-ant-…" : driver === "openrouter" ? "sk-or-v1-…" : (f?.keyHint ?? "");
  const fields: Extract<AuthInteraction, { kind: "credentials" }>["fields"] = [];
  if (!f || f.needsKey) fields.push({ id: "apiKey", label: "API key", secret: true, ...(hint ? { placeholder: hint } : {}) });
  if (f && (f.baseUrl === null || f.local)) fields.push({ id: "baseUrl", label: f.local ? "Server URL (optional)" : "Server URL", secret: false, placeholder: f.baseUrl ?? "https://llm.example.com" });
  return fields;
}
