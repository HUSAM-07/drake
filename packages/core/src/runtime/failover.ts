// A chat run's model calls with failover (01-runtimes.md §5): the bot's own link first; at a usage
// limit or a sign-out the call moves to the next usable link of a role's chain and stays there for
// the rest of the run. Each move is reported, so the run status can say where the work continued.
import { LLMError, type ChatRequest, type LLM } from "../llm/openrouter";
import { classifyFailure } from "./failure";
import type { RoleRun } from "./roles";
import type { ModelSelection, RunFailure } from "./types";

/** A link that's ready to call: its client and its fast model for the cheap calls. */
export interface FailoverTarget {
  link: ModelSelection;
  llm: LLM;
  fast: string;
}

export interface FailoverOptions {
  first: FailoverTarget;
  /** The role run over a chain that starts with `first.link`, made on the first failure only. */
  roleRun: () => Promise<RoleRun>;
  /** A ready client for a link, or null when it can't be used (no key, removed). */
  open: (link: ModelSelection) => Promise<FailoverTarget | null>;
  onFailover: (move: { from: ModelSelection; to: ModelSelection | null; failure: RunFailure }) => void;
}

const MOVES = new Set(["usage_limit", "unauthenticated"]);

function failureOf(err: unknown): RunFailure {
  const e = err as Partial<LLMError> & Error;
  return classifyFailure({ message: e?.message ?? String(err), ...(e instanceof LLMError ? { status: e.status, retryAfter: e.retryAfter } : {}) });
}

export function failoverLLM(o: FailoverOptions): LLM {
  let current = o.first;
  let run: RoleRun | null = null;

  /** The request on the current link: the conversation model becomes the link's model, cheap calls its fast one. */
  const onLink = (req: ChatRequest): ChatRequest => (current === o.first ? req : { ...req, model: req.model === o.first.link.model ? current.link.model : current.fast });

  /** After a failure: true when the call should go again on a new current link. */
  const move = async (err: unknown): Promise<boolean> => {
    const failure = failureOf(err);
    if (!MOVES.has(failure.reason)) return false;
    if (!run) {
      run = await o.roleRun();
      run.next(); // the bot's own link, which just failed
    }
    let reason = failure;
    for (;;) {
      if (run.fail(reason).action !== "failover") return false;
      const from = current.link;
      const link = run.next();
      const target = link ? await o.open(link) : null;
      if (target) {
        current = target;
        o.onFailover({ from, to: link, failure });
        return true;
      }
      if (!link) {
        o.onFailover({ from, to: null, failure });
        return false;
      }
      // That link can't be opened (no key, removed): skip it like a sign-out.
      reason = { reason: "unauthenticated", message: "The connection can't be used.", retryable: false };
    }
  };

  const chat: LLM["chat"] = async (req) => {
    for (;;) {
      try {
        return await current.llm.chat(onLink(req));
      } catch (err) {
        if (!(await move(err))) throw err;
      }
    }
  };
  // Without streaming on the bot's own link, callers use chat (as they would without failover).
  if (!o.first.llm.stream) return { chat };
  return {
    chat,
    // Streamed calls move only before the first delta; after that the error is the run's.
    async *stream(req, signal) {
      for (;;) {
        const llm = current.llm;
        let started = false;
        try {
          if (!llm.stream) {
            // A link without streaming (after a move): its whole answer as deltas.
            const r = await llm.chat(onLink(req));
            started = true;
            if (r.content) yield { type: "text", text: r.content };
            for (const [index, t] of r.toolCalls.entries()) yield { type: "tool_call", index, id: t.id, name: t.function.name, argsDelta: t.function.arguments };
            yield { type: "usage", usage: r.usage };
            yield { type: "done", finishReason: r.finishReason, model: r.model };
            return;
          }
          for await (const d of llm.stream(onLink(req), signal)) {
            started = true;
            yield d;
          }
          return;
        } catch (err) {
          if (started || !(await move(err))) throw err;
        }
      }
    },
  };
}
