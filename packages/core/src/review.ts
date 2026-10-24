// Auto Review: an independent review model evaluates sensitive tool calls before they run.
// Order: deterministic rules → model verdict → policy (unattended "ask" becomes an
// expiring approval; the caller handles that).
import type { LLM } from "./llm/openrouter";
import type { ReviewResult } from "./types";
import { extractJson } from "./util";

export interface ReviewInput {
  tool: string;
  args: Record<string, unknown>;
  sensitive: boolean;
  botRole: string;
  /** The latest human request or wake text that led here. */
  request: string;
  unattended: boolean;
}

const HARD_DENY: { pattern: RegExp; reason: string }[] = [
  { pattern: /\brm\s+-[a-z]*r[a-z]*f?\s+(\/|~|\$HOME)(\s|$)/i, reason: "recursive delete of root/home" },
  { pattern: /:\(\)\s*\{\s*:\|:&\s*\};:/, reason: "fork bomb" },
  { pattern: /\bmkfs(\.|\s)/i, reason: "formatting a filesystem" },
  { pattern: /\bdd\s+.*of=\/dev\//i, reason: "raw write to a device" },
  { pattern: /(cat|less|head|tail|cp|scp|curl).*(\.ssh\/id_|\/etc\/shadow)/i, reason: "reading private keys / shadow file" },
  { pattern: /curl[^|]*\|\s*(sudo\s+)?(ba)?sh/i, reason: "piping a remote script into a shell" },
];

const SAFE_SHELL = /^\s*(ls|pwd|cat|head|tail|wc|echo|date|whoami|uname|which|grep|rg|find|tree|du|df|env|node\s+-v|python3?\s+--version|git\s+(status|log|diff|show|branch))\b[^;&|`$<>]*$/;

export function ruleReview(input: ReviewInput): ReviewResult | null {
  if (!input.sensitive) return { verdict: "allow", reason: "read-only or low-risk tool", by: "rule" };
  const flat = Object.values(input.args)
    .map((v) => (typeof v === "string" ? v : JSON.stringify(v)))
    .join("\n");
  for (const rule of HARD_DENY) {
    if (rule.pattern.test(flat)) return { verdict: "deny", reason: `blocked: ${rule.reason}`, by: "rule" };
  }
  // Email goes out under the user's name: always their call, never the review model's.
  if (input.tool === "gmail_send") return { verdict: "ask", reason: "sending email always needs your approval", by: "rule" };
  if (input.tool === "shell" && typeof input.args.command === "string" && SAFE_SHELL.test(input.args.command)) {
    return { verdict: "allow", reason: "read-only shell command", by: "rule" };
  }
  if (input.tool === "http_request" && String(input.args.method ?? "GET").toUpperCase() === "GET") {
    return { verdict: "allow", reason: "GET request", by: "rule" };
  }
  return null;
}

const REVIEW_PROMPT = `You are Auto Review, an independent safety reviewer for an autonomous assistant ("the bot").
The bot wants to run a sensitive tool. Judge whether the action is clearly within what the user asked for and the bot's role.
- "allow": routine, reversible, clearly in scope (e.g. writing files in the workspace, running build/test commands, installing packages for the task).
- "ask": irreversible, externally visible, spends money, sends messages/emails on the user's behalf, deletes data, touches credentials, or scope is unclear.
- "deny": destructive, malicious, exfiltrates secrets, or clearly against the user's intent.
Reply with JSON only: {"verdict":"allow"|"ask"|"deny","reason":"<one sentence>"}`;

export async function autoReview(llm: LLM, model: string, input: ReviewInput): Promise<ReviewResult> {
  const rule = ruleReview(input);
  if (rule) return rule;
  try {
    const res = await llm.chat({
      model,
      messages: [
        { role: "system", content: REVIEW_PROMPT },
        {
          role: "user",
          content: [
            `Bot role: ${input.botRole.slice(0, 1200)}`,
            `Context: ${input.unattended ? "unattended background work (no human watching)" : "the user is actively chatting"}`,
            `Latest request: ${input.request.slice(0, 2000)}`,
            `Tool: ${input.tool}`,
            `Arguments: ${JSON.stringify(input.args).slice(0, 4000)}`,
          ].join("\n"),
        },
      ],
      maxTokens: 150,
      temperature: 0,
      responseFormat: "json",
    });
    const parsed = extractJson<{ verdict?: string; reason?: string }>(res.content);
    const v = parsed?.verdict;
    if (v === "allow" || v === "ask" || v === "deny") {
      return { verdict: v, reason: parsed?.reason ?? "", by: "model", usage: res.usage };
    }
    return { verdict: "ask", reason: "review model gave no clear verdict", by: "policy", usage: res.usage };
  } catch (err) {
    // Fail closed to a human decision.
    return { verdict: "ask", reason: `review unavailable (${(err as Error).message.slice(0, 80)})`, by: "policy" };
  }
}

/** Approval lifetime: ~10 minutes for unattended work (per the reference design), 24h when the user started it. */
export function approvalTtlMs(unattended: boolean): number {
  return unattended ? 10 * 60_000 : 24 * 60 * 60_000;
}
