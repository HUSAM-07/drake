// Failures, the same way for every driver: a vendor's error (an HTTP status, a CLI's text) becomes
// one FailureReason, with `resetAt` when a usage limit says when it lifts. Every message passes
// through redact() before it's stored or sent anywhere (T3 Code provider-core failure.ts).
import type { FailureReason, RunFailure } from "./types";

const SECRET_PATTERNS: [RegExp, string][] = [
  // A URL's query string can carry a token (signed links, ?key=). Keep the path, drop the query.
  [/\b(https?:\/\/[^\s?#"'<>]+)\?[^\s"'<>]*/gi, "$1?[redacted]"],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [redacted]"],
  [/\b([A-Za-z0-9]*_?(?:token|secret|key|password))(["']?\s*[=:]\s*["']?)[^\s"'&,;]{6,}/gi, "$1$2[redacted]"],
  [/\bsk-ant-[A-Za-z0-9_-]{6,}/g, "sk-ant-[redacted]"],
  [/\bsk-or-v1-[A-Za-z0-9]{6,}/g, "sk-or-v1-[redacted]"],
  [/\bsk-[A-Za-z0-9_-]{8,}/g, "sk-[redacted]"],
  [/\bAIza[0-9A-Za-z_-]{20,}/g, "AIza[redacted]"],
  [/\b(xai|gsk|fw|csk)[-_][A-Za-z0-9]{16,}/g, "$1-[redacted]"],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/g, "gh_[redacted]"],
];

/** A message with anything that looks like a credential removed. Idempotent. */
export function redact(text: string): string {
  let out = text;
  for (const [re, to] of SECRET_PATTERNS) out = out.replace(re, to);
  return out;
}

const RETRYABLE: Record<FailureReason, boolean> = {
  usage_limit: false, // fail over (or wait for resetAt) rather than hammer it
  unauthenticated: false,
  provider_error: true,
  transport_error: true,
  permission_error: false,
  validation_error: false,
  not_installed: false,
  unknown: false,
};

const USAGE = /usage.?limit|limit reached|rate.?limit|quota|too many requests|insufficient (credits|balance|funds)|out of credits|hit your (usage )?limit|resource.?exhausted|overloaded your plan/i;
const UNAUTH = /not (logged|signed) in|unauthori[sz]ed|invalid (api[ _-]?key|x-api-key|credentials|token)|authentication (failed|required|error)|please (run|use) .{0,40}login|token (has )?expired|no api key|missing api key|401\b/i;
const NOT_INSTALLED = /command not found|ENOENT|no such file or directory.*(claude|codex)|exited with code 127/i;
const TRANSPORT = /ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|fetch failed|socket hang up|network error|request failed|timed? ?out/i;
const PERMISSION = /permission denied|not allowed|forbidden|access denied|403\b/i;
// An outdated CLI is refused until the user updates it (Grok: "426 Upgrade Required … via `grok update`"): not worth a retry.
const VALIDATION = /invalid_request|validation|bad request|unsupported (parameter|value)|400\b|422\b|\b426\b|upgrade required/i;
const PROVIDER = /overloaded|internal (server )?error|service unavailable|bad gateway|5\d\d\b|529\b/i;

/**
 * When a usage limit lifts, from what the vendor said: an epoch after a pipe (Claude Code's
 * "limit reached|1761840000"), "resets 3:40pm" / "resets at 15:40" (the next such time, in
 * `timeZoneOffsetMin` minutes east of UTC), or "try again in 3 hours 2 minutes". Null when unsaid.
 */
export function parseResetAt(text: string, now = Date.now(), timeZoneOffsetMin = 0): number | null {
  const epoch = /\|\s*(\d{10,13})\b/.exec(text) ?? /\breset(?:s|_at)?["']?\s*[:=]\s*(\d{10,13})\b/i.exec(text);
  if (epoch) {
    const n = Number(epoch[1]);
    return n < 1e12 ? n * 1000 : n;
  }
  const clock = /\bresets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(text);
  if (clock) {
    let h = Number(clock[1]) % 24;
    const m = Number(clock[2] ?? 0);
    const ap = clock[3]?.toLowerCase();
    if (ap === "pm" && h < 12) h += 12;
    if (ap === "am" && h === 12) h = 0;
    if (h > 23 || m > 59) return null;
    const local = new Date(now + timeZoneOffsetMin * 60_000);
    let at = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h, m) - timeZoneOffsetMin * 60_000;
    if (at <= now) at += 86_400_000;
    return at;
  }
  const rel = /\b(?:try again|retry|resets?|available again)\s+in\s+((?:\d+\s*(?:days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b[\s,and]*)+)/i.exec(text);
  if (rel) {
    const unit: Record<string, number> = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1000 };
    let ms = 0;
    for (const [, n, u] of rel[1].matchAll(/(\d+)\s*([dhms])/gi)) ms += Number(n) * unit[u.toLowerCase()];
    return ms ? now + ms : null;
  }
  return null;
}

/** An HTTP Retry-After header (seconds or a date) as a time, or null. */
export function retryAfterAt(header: string | null | undefined, now = Date.now()): number | null {
  if (!header) return null;
  const s = Number(header);
  if (Number.isFinite(s)) return now + s * 1000;
  const d = Date.parse(header);
  return Number.isFinite(d) ? d : null;
}

export interface FailureInput {
  message: string;
  /** HTTP status, when the failure came from an API. */
  status?: number;
  /** HTTP Retry-After, when there was one. */
  retryAfter?: string | null;
  now?: number;
}

/** The FailureReason for an error, with a redacted message and `resetAt` for usage limits. */
export function classifyFailure(input: FailureInput): RunFailure {
  const now = input.now ?? Date.now();
  const text = input.message ?? "";
  const s = input.status;
  let reason: FailureReason;
  if (s === 402 || s === 429 || USAGE.test(text)) reason = "usage_limit";
  else if (s === 401 || UNAUTH.test(text)) reason = "unauthenticated";
  else if (NOT_INSTALLED.test(text)) reason = "not_installed";
  else if (s === 403 || (s === undefined && PERMISSION.test(text))) reason = "permission_error";
  else if (s === 504 || (s === undefined && TRANSPORT.test(text))) reason = "transport_error";
  else if (s === 400 || s === 404 || s === 422 || (s === undefined && VALIDATION.test(text))) reason = "validation_error";
  else if ((s !== undefined && s >= 500) || PROVIDER.test(text)) reason = "provider_error";
  else reason = "unknown";
  const out: RunFailure = { reason, message: redact(text).slice(0, 2000), retryable: RETRYABLE[reason] };
  if (reason === "usage_limit") {
    const at = retryAfterAt(input.retryAfter, now) ?? parseResetAt(text, now);
    if (at) out.resetAt = at;
  }
  return out;
}

/** A failed turn's `error` (redacted) and `failure`, from a driver's raw error text. */
export function failedTurn(message: string, extra: Omit<FailureInput, "message"> = {}): { error: string; failure: RunFailure } {
  const failure = classifyFailure({ message, ...extra });
  return { error: failure.message, failure };
}
