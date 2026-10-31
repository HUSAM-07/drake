// The sign-in flow's words and buttons (03-connect-ux.md §3): what each phase says, which buttons
// show, and whether a credentials form can be sent. The flow itself is the server's.
import type { AuthFlow, AuthInteraction } from "@shipwith/core";

type Fields = Extract<AuthInteraction, { kind: "credentials" }>["fields"];

export const isActive = (f: AuthFlow | null) => !!f && (f.phase === "starting" || f.phase === "waiting" || f.phase === "verifying");

/** The line under the flow: what's happening, in the user's terms. */
export function phaseCopy(f: AuthFlow | null): string {
  if (!f) return "";
  const kind = f.interaction?.kind;
  switch (f.phase) {
    case "starting":
      return "Starting…";
    case "waiting":
      if (kind === "browser") return "Finish signing in in your browser.";
      if (kind === "terminal") return "Finish in the terminal below.";
      if (kind === "device_code") return "Waiting for you to finish…";
      return "";
    case "verifying":
      return kind === "credentials" ? "Checking the key…" : "Checking your account…";
    case "succeeded":
      return f.message || "Signed in.";
    case "failed":
      return f.message || "Sign-in didn't finish.";
    case "cancelled":
      return "Cancelled.";
  }
}

/**
 * A message the server left on a flow that's still waiting is its reason for sending you back
 * ("Anthropic didn't accept that key."): shown as an error, and you stay where you are.
 */
export const flowError = (f: AuthFlow | null) => (f && (f.phase === "failed" || (f.phase === "waiting" && f.interaction?.kind === "credentials")) && f.message ? f.message : null);

export type AuthButton = "sign_in" | "cancel" | "try_again" | "change_account";

/** The flow's button: Sign in → Cancel (while it runs) → Try again → Change account. */
export function authButton(f: AuthFlow | null, signedIn: boolean): AuthButton {
  if (isActive(f)) return "cancel";
  if (f?.phase === "failed" || f?.phase === "cancelled") return "try_again";
  if (f?.phase === "succeeded" || signedIn) return "change_account";
  return "sign_in";
}

/** A field the user may leave empty (the server labels these "(optional)"). */
export const isOptional = (label: string) => /\(optional\)/i.test(label);

/** Every required field has a value. */
export function credentialsReady(fields: Fields, values: Record<string, string>): boolean {
  return fields.every((f) => isOptional(f.label) || !!values[f.id]?.trim());
}

/** Only the fields that were filled, trimmed (an empty optional URL must not overwrite a saved one). */
export function credentialsPayload(fields: Fields, values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    const v = values[f.id]?.trim();
    if (v) out[f.id] = v;
  }
  return out;
}

/**
 * The code from what the user pasted after a browser sign-in: the callback page's address (its
 * `code` parameter), or the bare code.
 */
export function callbackCode(pasted: string): string | null {
  const t = pasted.trim();
  if (!t) return null;
  try {
    const u = new URL(t);
    return u.searchParams.get("code") || null;
  } catch {
    return /^[\w.~-]{6,}$/.test(t) ? t : null;
  }
}
