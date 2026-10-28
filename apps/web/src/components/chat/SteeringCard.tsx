// Steering a running agent, above the composer. Our own build of the behaviour AffectUI's Agent
// Steering describes (a Pro component, so nothing is copied): the run and what it's doing now, your
// notes queued for its next step (each can go Now, which interrupts, or be taken back), and Stop.
// A message sent while the agent works joins the run at its next step (the server queues it).
import type { BotSummary } from "@shipwith/core";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Square, X, Zap } from "@/components/icons";
import { Trace, TraceDescription, TraceIcon, TraceLine, TraceTitle } from "@/components/ui/trace";
import { actions, useStore } from "../../lib/store";
import { Avatar } from "../ui";

const ACTIVE = new Set(["queued", "running", "waiting_approval"]);

function elapsed(since: number): string {
  const s = Math.max(0, Math.round((Date.now() - since) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

export function SteeringCard({ bot }: { bot: BotSummary }) {
  const run = useStore((s) => s.runs[bot.id]);
  const activity = useStore((s) => s.activity[bot.id]);
  const notes = useStore((s) => s.notes[bot.id]) ?? [];
  const [, tick] = useState(0);
  const active = !!run && ACTIVE.has(run.status);

  useEffect(() => {
    void actions.loadNotes(bot.id);
  }, [bot.id, active]);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [active]);

  return (
    <AnimatePresence initial={false}>
      {active && run && (
        <motion.section
          key={run.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.2 }}
          aria-label={`${bot.name} is working`}
          className="mb-2 overflow-hidden rounded-2xl bg-background text-[13px] ring-1 ring-border"
        >
          <div className="flex items-center gap-2.5 px-3.5 pt-3 pb-2">
            <Avatar bot={bot} size={22} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{run.status === "waiting_approval" ? `${bot.name} is waiting for you` : `${bot.name} is working`}</span>
              <span className="block text-[12px] text-muted-foreground tabular-nums">
                Step {Math.max(1, run.steps)} · {elapsed(run.startedAt)}
              </span>
            </span>
            <button type="button" onClick={() => actions.interrupt(bot.id)} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground" aria-label={`Stop ${bot.name}`}>
              <Square size={11} weight="fill" /> Stop
            </button>
          </div>
          <Trace className="px-3.5 pb-2.5">
            <TraceLine status="running">
              <TraceIcon>
                <span className="size-1.5 rounded-full bg-foreground" />
              </TraceIcon>
              <TraceTitle>{activity?.detail ? `Using ${activity.detail}` : activity?.step === "tool" ? "Using a tool" : "Thinking"}</TraceTitle>
            </TraceLine>
          </Trace>
          {notes.length > 0 && (
            <div className="border-t border-border px-3.5 pt-2 pb-2.5">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                Queued for the next step <span className="rounded bg-muted px-1 tabular-nums">{notes.length}</span>
              </div>
              <ul className="space-y-1.5">
                {notes.map((n) => (
                  <li key={n.id} className="flex items-start gap-2 rounded-xl bg-muted py-1.5 pr-1.5 pl-3">
                    <span className="min-w-0 flex-1 py-1 leading-snug break-words">{n.text}</span>
                    <button type="button" onClick={() => actions.interrupt(bot.id)} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2 text-[12px] font-medium text-foreground-2 transition-colors hover:bg-background hover:text-foreground" title="Interrupt the current step and act on this now">
                      <Zap size={12} weight="fill" /> Now
                    </button>
                    <button type="button" onClick={() => actions.retractNote(bot.id, n.id)} className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground" aria-label="Take back this note">
                      <X size={12} weight="bold" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="border-t border-border px-3.5 py-1.5 text-[11.5px] text-muted-foreground">
            <span className="kbd">↵</span> joins the next step · <span className="kbd">⌘ ↵</span> interrupts now
          </p>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
