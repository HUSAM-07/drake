// Wake router: dedupe, prioritise, coalesce, and the cost-ladder gate.
//
// From the reference architecture: every wake is NOT a full model turn. Human-initiated
// wakes always run; background wakes (webhooks, heartbeats, prompt-less routines) first
// go through a cheap model that decides whether a full turn is warranted. This is the
// fix for "idle bots woke, thought, and decided they had nothing to tell me".
import type { LLM } from "./llm/openrouter";
import type { Usage, WakeEvent, WakeKind } from "./types";
import { extractJson } from "./util";

export const WAKE_PRIORITY: Record<WakeKind, number> = {
  user_message: 100,
  approval: 90,
  bot_message: 70,
  webhook: 50,
  routine: 40,
  heartbeat: 10,
  task: 80,
};

export function isHumanInitiated(kind: WakeKind): boolean {
  // A board task was delegated by a person: its result belongs in the chat and approvals wait for them.
  return kind === "user_message" || kind === "approval" || kind === "task";
}

/** Background wakes are those where nobody is waiting for an answer. */
export function isUnattended(kind: WakeKind): boolean {
  return kind === "routine" || kind === "heartbeat" || kind === "webhook" || kind === "bot_message";
}

export function needsGate(events: Pick<WakeEvent, "kind" | "text">[]): boolean {
  if (events.length === 0) return false;
  return events.every(
    (e) => e.kind === "heartbeat" || e.kind === "webhook" || (e.kind === "routine" && !e.text.trim()),
  );
}

/** Sort pending events: priority desc, then arrival asc. */
export function prioritise<T extends Pick<WakeEvent, "priority" | "receivedAt">>(events: T[]): T[] {
  return [...events].sort((a, b) => b.priority - a.priority || a.receivedAt - b.receivedAt);
}

/**
 * Choose which pending events start the next run. The highest-priority event leads;
 * every other pending event on the same thread is coalesced into the same run so a
 * burst of messages becomes one turn rather than N.
 */
export function selectBatch<T extends Pick<WakeEvent, "priority" | "receivedAt" | "thread" | "kind">>(
  pending: T[],
  maxBatch = 20,
): T[] {
  if (pending.length === 0) return [];
  const sorted = prioritise(pending);
  const lead = sorted[0];
  const batch = sorted.filter((e) => e.thread === lead.thread).slice(0, maxBatch);
  // Keep chronological order inside the batch so the model reads events as they happened.
  return batch.sort((a, b) => a.receivedAt - b.receivedAt);
}

export interface GateDecision {
  proceed: boolean;
  reason: string;
  /** Set when the gate model was called. */
  usage?: Usage;
}

const GATE_PROMPT = `You are the wake-up gate for an always-on assistant bot.
A background event woke the bot. Decide if it is worth a full (expensive) agent turn.
Proceed only if the event plausibly requires the bot to act, investigate, or tell the user something new.
Do NOT proceed for: no-op heartbeats with nothing new, duplicate notifications, pure noise, or events unrelated to the bot's role.
Reply with JSON only: {"proceed": true|false, "reason": "<short>"}`;

export async function gateWake(
  llm: LLM,
  model: string,
  botRole: string,
  events: Pick<WakeEvent, "kind" | "text" | "author">[],
): Promise<GateDecision> {
  const list = events
    .map((e, i) => `${i + 1}. [${e.kind}${e.author ? ` from ${e.author}` : ""}] ${e.text.slice(0, 1500)}`)
    .join("\n");
  try {
    const res = await llm.chat({
      model,
      messages: [
        { role: "system", content: GATE_PROMPT },
        { role: "user", content: `Bot role:\n${botRole.slice(0, 1500)}\n\nEvents:\n${list}` },
      ],
      maxTokens: 120,
      temperature: 0,
      responseFormat: "json",
    });
    const parsed = extractJson<{ proceed?: boolean; reason?: string }>(res.content);
    if (!parsed || typeof parsed.proceed !== "boolean") {
      return { proceed: true, reason: "gate returned unparseable output; failing open", usage: res.usage };
    }
    return { proceed: parsed.proceed, reason: parsed.reason ?? "", usage: res.usage };
  } catch (err) {
    // Fail open: a gate outage must not silently drop work.
    return { proceed: true, reason: `gate error: ${(err as Error).message}` };
  }
}
