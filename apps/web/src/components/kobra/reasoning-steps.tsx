// Reasoning Steps (Kobra): a model working before it answers. The current stage label shimmers
// beside a pulsing dot grid and steps through `stages` every `stageMs`; the sources it reads pop
// in as chips, and its reasoning streams in a line every `reasonMs`. When it is finished it settles
// into a collapsed "Thought for 6s" disclosure that opens onto the whole trail: stages ticked
// off, the sources, the reasoning. The clock pauses while offscreen; under reduced motion it
// shows the settled state straight away.
import "./styles/reasoning-steps.css";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { Check, ChevronDown } from "@/components/icons-kobra";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";

export interface ReasoningSource {
  title: string;
  /** A logo or icon for the chip (ServiceIcon, IntegrationLogo, a Phosphor icon). */
  icon?: ReactNode;
}

export interface ReasoningStepsProps {
  /** Stage labels, in order ("Reading the incident call"). */
  stages: string[];
  /** What it reads along the way; each pops in as a chip. */
  sources?: ReasoningSource[];
  /** Lines of reasoning, streamed one at a time. */
  reasoning?: string[];
  /** Milliseconds per stage. */
  stageMs?: number;
  /** Milliseconds per reasoning line. */
  reasonMs?: number;
  /** Called once it settles. */
  onDone?: () => void;
  className?: string;
}

/** The working mark: nine dots that pulse round the ring, the centre still. */
export function DotGrid({ className }: { className?: string }) {
  // Clockwise order round the ring, so the pulse travels.
  const order = [0, 1, 2, 7, -1, 3, 6, 5, 4];
  return (
    <span aria-hidden data-slot="dot-grid" className={cn("k-dotgrid grid size-3.5 shrink-0 grid-cols-3 place-items-center gap-[2px]", className)}>
      {order.map((o, i) => (
        <span key={i} className="size-[3px] rounded-full bg-current" style={o < 0 ? { animation: "none", opacity: 0.45 } : { animationDelay: `${(o / 8) * 1.4 - 1.4}s` }} />
      ))}
    </span>
  );
}

function plan(stages: number, sources: number, reasoning: number, stageMs: number, reasonMs: number) {
  const stageEnd = Math.max(1, stages) * stageMs;
  const sourceAt = Array.from({ length: sources }, (_, j) => Math.round(((j + 0.6) * stageEnd) / (sources + 0.6)));
  const reasonStart = Math.min(stageMs * 0.6, stageEnd);
  const reasonAt = Array.from({ length: reasoning }, (_, k) => reasonStart + k * reasonMs);
  const total = Math.max(stageEnd, reasoning ? reasonAt[reasoning - 1]! + reasonMs : 0);
  return { sourceAt, reasonAt, total };
}

export function ReasoningSteps({ stages, sources = [], reasoning = [], stageMs = 1750, reasonMs = 650, onDone, className }: ReasoningStepsProps) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.2 });
  const { sourceAt, reasonAt, total } = plan(stages.length, sources.length, reasoning.length, stageMs, reasonMs);
  const [elapsed, setElapsed] = useState(0);
  const [open, setOpen] = useState(false);
  const done = reduced || elapsed >= total;
  const panelId = useId();

  useEffect(() => {
    if (done || !inView) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      setElapsed((e) => Math.min(total, e + (now - last)));
      last = now;
    }, 80);
    return () => window.clearInterval(id);
  }, [done, inView, total]);

  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    if (done) doneRef.current?.();
  }, [done]);

  const stage = Math.min(stages.length - 1, Math.floor(elapsed / stageMs));
  const shownSources = sources.filter((_, j) => elapsed >= sourceAt[j]!);
  const shownLines = reasoning.filter((_, k) => elapsed >= reasonAt[k]!);
  const seconds = Math.max(1, Math.round(total / 1000));
  const t = { duration: reduced ? 0 : DUR.base, ease: EASE };

  return (
    <div ref={ref} data-slot="reasoning-steps" data-state={done ? "done" : "working"} className={cn("w-full min-w-0 py-1 text-sm", className)}>
      <AnimatePresence mode="wait" initial={false}>
        {!done ? (
          <motion.div key="working" exit={{ opacity: 0, filter: "blur(2px)" }} transition={{ duration: DUR.fast, ease: EASE }} className="flex flex-col gap-2.5">
            <div className="flex min-h-6 items-center gap-2 text-foreground" role="status" aria-live="polite">
              <DotGrid className="text-muted-foreground" />
              <span className="sr-only">{stages[stage]}</span>
              <span className="grid min-w-0" aria-hidden>
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.span
                    key={stage}
                    className="k-shimmer-text truncate font-medium [grid-area:1/1]"
                    initial={{ opacity: 0, y: 6, filter: "blur(2px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -6, filter: "blur(2px)" }}
                    transition={t}
                  >
                    {stages[stage] ?? "Thinking"}
                  </motion.span>
                </AnimatePresence>
              </span>
            </div>
            {shownSources.length > 0 && (
              <ul className="flex flex-wrap gap-2" aria-label="Sources">
                <AnimatePresence initial={false}>
                  {shownSources.map((s) => (
                    <motion.li key={s.title} initial={{ opacity: 0, scale: 0.85, filter: "blur(3px)" }} animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }} transition={{ type: "spring", stiffness: 520, damping: 34 }}>
                      <SourceChip source={s} />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
            {shownLines.length > 0 && (
              <div className={cn("flex max-h-32 flex-col justify-end overflow-hidden", shownLines.length > 3 && "[mask-image:linear-gradient(to_bottom,transparent,black_2.5rem)]")}>
                <ul className="flex flex-col gap-1.5 border-s border-border ps-3 text-[13px] leading-relaxed text-muted-foreground">
                  {shownLines.map((line, k) => (
                    <motion.li key={k} initial={{ opacity: 0, y: 4, filter: "blur(3px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={t}>
                      {line}
                    </motion.li>
                  ))}
                </ul>
              </div>
            )}
          </motion.div>
        ) : (
          <motion.div key="done" initial={reduced ? false : { opacity: 0, filter: "blur(2px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} transition={t}>
            <button
              type="button"
              data-slot="reasoning-steps-trigger"
              data-sound={open ? "close" : "open"}
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpen((o) => !o)}
              className="-mx-1.5 inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              Thought for {seconds}s
              <ChevronDown size={12} weight="bold" className={cn("transition-transform duration-200", open && "rotate-180")} />
            </button>
            <AnimatePresence initial={false}>
              {open && (
                <motion.div
                  id={panelId}
                  key="trail"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: reduced ? 0 : DUR.slow, ease: EASE }}
                  className="overflow-hidden"
                >
                  <div data-slot="reasoning-steps-trail" className="flex flex-col gap-4 pt-2 pb-1">
                    <ol className="relative flex flex-col gap-2.5">
                      <span aria-hidden className="absolute start-[7px] top-2 bottom-2 w-px bg-border" />
                      {stages.map((s, i) => (
                        <li key={i} className="relative flex items-center gap-2.5 text-foreground-2">
                          <span className="grid size-[15px] shrink-0 place-items-center rounded-full bg-success-subtle text-success">
                            <Check size={9} weight="bold" />
                          </span>
                          {s}
                        </li>
                      ))}
                    </ol>
                    {sources.length > 0 && (
                      <ul className="flex flex-wrap gap-2" aria-label="Sources">
                        {sources.map((s) => (
                          <li key={s.title}>
                            <SourceChip source={s} />
                          </li>
                        ))}
                      </ul>
                    )}
                    {reasoning.length > 0 && (
                      <div className="flex flex-col gap-1.5 border-s border-border ps-3 text-[13px] leading-relaxed text-muted-foreground">
                        {reasoning.map((line, k) => (
                          <p key={k}>{line}</p>
                        ))}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SourceChip({ source }: { source: ReasoningSource }) {
  return (
    <span data-slot="reasoning-source" className="inline-flex h-8 max-w-64 items-center gap-2 rounded-full bg-background px-3 text-[13px] text-foreground k-raise" title={source.title}>
      {source.icon && <span className="grid size-4 shrink-0 place-items-center [&_svg]:size-4 [&_img]:size-4">{source.icon}</span>}
      <span className="truncate">{source.title}</span>
    </span>
  );
}
