// Question Card (Kobra): questions an agent needs answered before it continues. A header with
// a progress ring and "N of M answered"; one question at a time with a hint, options lettered
// A–E (press the letter to choose, arrows to move), "Something else…" that turns into a text
// field, Skip and Next (⌘↵ / Ctrl+Enter), a slide between questions, and a summary at the end
// where any answer can be edited before sending. Next stays disabled until there's an answer.
// One part, QuestionCard, driven by props; answers are value / defaultValue / onValueChange.
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, MessageCircleQuestion, Pencil, RotateCcw } from "@/components/icons-kobra";
import { cn, DUR, EASE, useControllableState, useReducedMotion } from "./_shared";
import { Button } from "./button";
import { Shortcut } from "./kbd";

export interface Question {
  id: string;
  question: string;
  hint?: string;
  /** Up to four or five choices; letters are assigned in order. */
  options: string[];
  /** Offer "Something else…" as the last option (default true). */
  other?: boolean;
}

/** An answer per question id: the chosen text, or null when skipped. */
export type Answers = Record<string, string | null>;

export interface QuestionCardProps {
  questions: Question[];
  value?: Answers;
  defaultValue?: Answers;
  onValueChange?: (answers: Answers) => void;
  /** Called with the answers when they're sent from the summary. */
  onComplete?: (answers: Answers) => void;
  title?: string;
  disabled?: boolean;
  className?: string;
}

const LETTERS = "ABCDEFGH";

function Ring({ value, total }: { value: number; total: number }) {
  const r = 6.5;
  const c = 2 * Math.PI * r;
  const done = total > 0 && value >= total;
  return (
    <svg viewBox="0 0 16 16" className="size-4 shrink-0" aria-hidden>
      <circle cx="8" cy="8" r={r} fill="none" strokeWidth="1.6" style={{ stroke: "var(--border-strong)" }} />
      <circle
        cx="8"
        cy="8"
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - (total ? value / total : 0))}
        transform="rotate(-90 8 8)"
        className={cn("transition-[stroke-dashoffset,color] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none", done ? "text-success" : "text-foreground")}
      />
    </svg>
  );
}

export function QuestionCard({ questions, value, defaultValue = {}, onValueChange, onComplete, title = "Questions", disabled = false, className }: QuestionCardProps) {
  const reduced = useReducedMotion();
  const [answers, setAnswers] = useControllableState<Answers>({ value, defaultValue, onChange: onValueChange });
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [sent, setSent] = useState(false);
  // Questions whose "Something else…" field is open, and what's typed there.
  const [otherOpen, setOtherOpen] = useState<Record<string, boolean>>({});
  const [otherText, setOtherText] = useState<Record<string, string>>({});
  const [active, setActive] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const otherInput = useRef<HTMLInputElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const headingId = useId();

  const total = questions.length;
  const answered = questions.filter((q) => typeof answers[q.id] === "string" && answers[q.id]).length;
  const summary = step >= total;
  const q = questions[Math.min(step, total - 1)];
  const current = q ? answers[q.id] : undefined;
  const canNext = !!q && typeof current === "string" && current.trim().length > 0;

  const go = (to: number) => {
    setDir(to >= step ? 1 : -1);
    setStep(Math.max(0, Math.min(total, to)));
  };
  const choose = (text: string) => {
    if (!q || disabled) return;
    setOtherOpen((o) => ({ ...o, [q.id]: false }));
    setAnswers((a) => ({ ...a, [q.id]: text }));
  };
  const openOther = () => {
    if (!q || disabled) return;
    setOtherOpen((o) => ({ ...o, [q.id]: true }));
    setAnswers((a) => ({ ...a, [q.id]: otherText[q.id] ?? "" }));
    requestAnimationFrame(() => otherInput.current?.focus());
  };
  const next = () => canNext && go(step + 1);
  const skip = () => {
    if (!q) return;
    setAnswers((a) => ({ ...a, [q.id]: null }));
    go(step + 1);
  };
  const send = () => {
    setSent(true);
    onComplete?.(answers);
  };
  const reset = () => {
    setAnswers({});
    setOtherOpen({});
    setOtherText({});
    setSent(false);
    go(0);
  };

  // Letters, arrows and ⌘↵ work while the card has the pointer or focus.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e: KeyboardEvent) => {
    if (disabled || sent) return;
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (summary) send();
      else next();
      return;
    }
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (summary || !q || e.metaKey || e.ctrlKey || e.altKey) return;
    const idx = LETTERS.indexOf(e.key.toUpperCase());
    const count = q.options.length + (q.other !== false ? 1 : 0);
    if (e.key.length === 1 && idx >= 0 && idx < count) {
      e.preventDefault();
      if (idx < q.options.length) choose(q.options[idx]!);
      else openOther();
    }
  };
  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [active]);

  const onGroupKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const items = Array.from(groupRef.current?.querySelectorAll<HTMLElement>("[role=radio]") ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const target = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    e.preventDefault();
    items[target]?.focus();
  };

  const slide = {
    initial: (d: number) => (reduced ? { opacity: 0 } : { opacity: 0, x: 20 * d }),
    animate: { opacity: 1, x: 0 },
    exit: (d: number) => (reduced ? { opacity: 0 } : { opacity: 0, x: -20 * d }),
  };

  const optionRow = "flex w-full min-w-0 items-center gap-3 rounded-lg px-2.5 py-2 text-start outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/25";
  const letterBox = (on: boolean) =>
    cn("grid size-6 shrink-0 place-items-center rounded-[6px] font-mono text-[11px] font-medium transition-colors duration-150", on ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground k-raise");

  return (
    <section
      ref={rootRef}
      data-slot="question-card"
      aria-labelledby={headingId}
      aria-disabled={disabled || undefined}
      onPointerEnter={() => setActive(true)}
      onPointerLeave={() => setActive(!!rootRef.current?.contains(document.activeElement))}
      onFocus={() => setActive(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setActive(false)}
      className={cn("w-full max-w-lg min-w-0 rounded-2xl border bg-card p-4 text-card-foreground sm:p-5", disabled && "opacity-60", className)}
    >
      <header className="flex items-center gap-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-info-subtle text-info k-raise">
          <MessageCircleQuestion weight="bold" className="size-4" />
        </span>
        <h3 id={headingId} className="min-w-0 flex-1 truncate text-base font-medium tracking-tight">
          {title}
        </h3>
        <span className="flex shrink-0 items-center gap-2 text-[13px] text-muted-foreground">
          <span aria-live="polite" className="tabular-nums">
            {sent ? "Sent" : `${answered} of ${total} answered`}
          </span>
          {sent ? (
            <span className="grid size-4 place-items-center rounded-full bg-success text-primary-foreground">
              <Check weight="bold" className="size-2.5" />
            </span>
          ) : (
            <Ring value={answered} total={total} />
          )}
        </span>
      </header>

      <div className="relative mt-4 overflow-hidden">
        {total === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No questions. The agent has what it needs.</p>
        ) : (
          <AnimatePresence mode="wait" initial={false} custom={dir}>
            {summary ? (
              <motion.div key="summary" custom={dir} variants={slide} initial="initial" animate="animate" exit="exit" transition={{ duration: DUR.base, ease: EASE }}>
                <p className="text-base">{sent ? "Your answers" : "Check your answers"}</p>
                <p className="mt-0.5 text-[14px] text-muted-foreground">{sent ? "The agent has them and is carrying on." : "Edit any of them before they go to the agent."}</p>
                <ol className="mt-3 max-h-72 divide-y divide-border-faint overflow-y-auto rounded-xl bg-muted/60">
                  {questions.map((item, i) => {
                    const a = answers[item.id];
                    return (
                      <li key={item.id} className="flex items-start gap-3 px-3 py-2.5">
                        <span className="mt-0.5 font-mono text-[11px] text-tertiary tabular-nums">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] text-muted-foreground">{item.question}</p>
                          <p className={cn("mt-0.5 text-sm [overflow-wrap:anywhere]", typeof a === "string" && a ? "text-foreground" : "text-tertiary italic")}>{typeof a === "string" && a ? a : "Skipped"}</p>
                        </div>
                        {!sent && (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => go(i)}
                            aria-label={`Edit the answer to: ${item.question}`}
                            title="Edit"
                            data-sound="tap"
                            className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 disabled:opacity-45"
                          >
                            <Pencil className="size-3.5" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </motion.div>
            ) : (
              q && (
                <motion.div key={q.id} custom={dir} variants={slide} initial="initial" animate="animate" exit="exit" transition={{ duration: DUR.base, ease: EASE }}>
                  <div aria-live="polite">
                    <p id={`${headingId}-q`} className="text-base [overflow-wrap:anywhere]">
                      <span className="sr-only">
                        Question {step + 1} of {total}:{" "}
                      </span>
                      {q.question}
                    </p>
                    {q.hint && <p className="mt-0.5 text-[14px] text-muted-foreground">{q.hint}</p>}
                  </div>
                  <div ref={groupRef} role="radiogroup" aria-labelledby={`${headingId}-q`} onKeyDown={onGroupKey} className="-mx-2.5 mt-3 space-y-0.5">
                    {q.options.map((opt, i) => {
                      const on = current === opt && !otherOpen[q.id];
                      return (
                        <button
                          key={opt}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          disabled={disabled}
                          data-sound="select"
                          onClick={() => choose(opt)}
                          className={cn(optionRow, on ? "bg-accent" : "hover:bg-accent/60", "disabled:pointer-events-none")}
                        >
                          <span aria-hidden className={letterBox(on)}>
                            {LETTERS[i]}
                          </span>
                          <span className="min-w-0 text-[15px] [overflow-wrap:anywhere]">{opt}</span>
                        </button>
                      );
                    })}
                    {q.other !== false &&
                      (otherOpen[q.id] ? (
                        <div role="radio" aria-checked tabIndex={-1} className={cn(optionRow, "bg-accent focus-within:ring-3 focus-within:ring-ring/25")}>
                          <span aria-hidden className={letterBox(true)}>
                            {LETTERS[q.options.length]}
                          </span>
                          <input
                            ref={otherInput}
                            value={otherText[q.id] ?? ""}
                            disabled={disabled}
                            placeholder="Something else…"
                            aria-label="Your own answer"
                            onChange={(e) => {
                              const v = e.target.value;
                              setOtherText((o) => ({ ...o, [q.id]: v }));
                              setAnswers((a) => ({ ...a, [q.id]: v }));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
                                e.preventDefault();
                                next();
                              }
                              if (e.key === "Escape") {
                                e.preventDefault();
                                setOtherOpen((o) => ({ ...o, [q.id]: false }));
                                setAnswers((a) => {
                                  const rest = { ...a };
                                  delete rest[q.id];
                                  return rest;
                                });
                              }
                            }}
                            className="w-full min-w-0 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
                          />
                        </div>
                      ) : (
                        <button type="button" role="radio" aria-checked={false} disabled={disabled} data-sound="select" onClick={openOther} className={cn(optionRow, "hover:bg-accent/60 disabled:pointer-events-none")}>
                          <span aria-hidden className={letterBox(false)}>
                            {LETTERS[q.options.length]}
                          </span>
                          <span className="text-[15px] text-muted-foreground">{otherText[q.id] || "Something else…"}</span>
                        </button>
                      ))}
                  </div>
                </motion.div>
              )
            )}
          </AnimatePresence>
        )}
      </div>

      {total > 0 && (
        <footer className="mt-4 flex flex-wrap items-center gap-2">
          {summary ? (
            <>
              <Button variant="ghost" size="sm" onClick={reset} disabled={disabled}>
                <RotateCcw />
                Start over
              </Button>
              {!sent && (
                <Button size="sm" className="ms-auto pe-1.5" onClick={send} disabled={disabled} aria-keyshortcuts="Meta+Enter Control+Enter">
                  Send answers
                  <Shortcut keys="mod+enter" size="sm" className="ms-0.5 [&_kbd]:bg-primary-foreground/15 [&_kbd]:text-primary-foreground [&_kbd]:shadow-none" />
                </Button>
              )}
            </>
          ) : (
            <>
              {step > 0 && (
                <Button variant="ghost" size="sm" onClick={() => go(step - 1)} disabled={disabled}>
                  Back
                </Button>
              )}
              <span className="ms-auto flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={skip} disabled={disabled}>
                  Skip
                </Button>
                <Button size="sm" className="pe-1.5" onClick={next} disabled={disabled || !canNext} aria-keyshortcuts="Meta+Enter Control+Enter">
                  {step === total - 1 ? "Review" : "Next"}
                  <Shortcut keys="mod+enter" size="sm" className="ms-0.5 [&_kbd]:bg-primary-foreground/15 [&_kbd]:text-primary-foreground [&_kbd]:shadow-none" />
                </Button>
              </span>
            </>
          )}
        </footer>
      )}
    </section>
  );
}
