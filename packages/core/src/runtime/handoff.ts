// The handoff a run carries to the next link of its role (or to a fresh session on a driver that
// can't resume): built from what the run already has, never an LLM summary (T3 Code
// ContextHandoffService). Deterministic: the same input always gives the same text.
//
// Budgeted (16k tokens by default). The user's newest instruction is never cut; if it can't fit,
// the handoff fails loudly. Then, in order of what survives: acceptance criteria, the last two
// turns, the diff stat, and the spec (cut from the end).
import { estimateTokens } from "../util";

export interface HandoffTurn {
  role: "user" | "assistant";
  text: string;
  /** Commands the turn ran ("pnpm test"). */
  commands?: string[];
}

export interface HandoffInput {
  /** Why the work moved ("Claude Max hit its 5-hour limit (resets 3:40pm)"). */
  reason?: string;
  spec: string;
  acceptance?: string[];
  /** `git diff --stat` against the base. */
  diffStat?: string;
  /** The run's turns, oldest first; only the last two are used. */
  turns?: HandoffTurn[];
  /** The newest instruction: never truncated. */
  instruction: string;
}

export class HandoffError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HandoffError";
  }
}

export const HANDOFF_BUDGET_TOKENS = 16_000;
/** Rows (turn lines, criteria, diff lines) are compacted to this many characters. */
export const HANDOFF_ROW_CHARS = 240;
const DIFF_LINES = 80;


const row = (s: string) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > HANDOFF_ROW_CHARS ? `${one.slice(0, HANDOFF_ROW_CHARS - 1)}…` : one;
};

export function buildHandoff(input: HandoffInput, budgetTokens = HANDOFF_BUDGET_TOKENS): { text: string; tokens: number; dropped: string[] } {
  const header = `You are continuing work another agent started.${input.reason ? ` ${row(input.reason)}` : ""} Everything you need is below; the repository already has its changes.`;
  const instruction = `## Your instruction\n\n${input.instruction.trim()}`;
  const budget = budgetTokens * 4; // in characters
  const fixed = header.length + instruction.length + 4;
  if (fixed > budget) throw new HandoffError(`The newest instruction (${estimateTokens(input.instruction)} tokens) doesn't fit the ${budgetTokens}-token handoff budget.`);

  const acceptance = input.acceptance?.length ? `## Acceptance criteria\n\n${input.acceptance.map((a) => `- ${row(a)}`).join("\n")}` : "";
  const turns = (input.turns ?? []).slice(-2);
  const recent = turns.length
    ? `## The last turns\n\n${turns
        .map((t) => [`${t.role === "user" ? "User" : "Agent"}: ${row(t.text)}`, ...(t.commands ?? []).map((c) => `  $ ${row(c)}`)].join("\n"))
        .join("\n")}`
    : "";
  const diffLines = (input.diffStat ?? "").split("\n").filter((l) => l.trim());
  const diff = diffLines.length ? `## Changes so far (git diff --stat)\n\n${diffLines.slice(-DIFF_LINES).map(row).join("\n")}` : "";

  // What survives a tight budget, most important first. The spec takes what's left.
  const optional: [string, string][] = [
    ["acceptance", acceptance],
    ["turns", recent],
    ["diff", diff],
  ];
  const dropped: string[] = [];
  let left = budget - fixed;
  const kept = new Map<string, string>();
  for (const [name, text] of optional) {
    if (!text) continue;
    if (text.length + 2 <= left) {
      kept.set(name, text);
      left -= text.length + 2;
    } else dropped.push(name);
  }
  let spec = "";
  const specBody = input.spec.trim();
  if (specBody) {
    const head = "## Spec\n\n";
    const room = left - head.length - 2;
    if (room >= specBody.length) spec = head + specBody;
    else if (room > 200) {
      const marker = "\n\n…[the rest of the spec was cut to fit]";
      spec = head + specBody.slice(0, room - marker.length) + marker;
      dropped.push("spec_tail");
    } else dropped.push("spec");
  }

  const text = [header, spec, kept.get("acceptance"), kept.get("diff"), kept.get("turns"), instruction].filter(Boolean).join("\n\n");
  return { text, tokens: estimateTokens(text), dropped };
}
