// Plan Card (Kobra): a plan an agent is asking to run. An icon tile, the title and a download
// button; a description; a To-dos box that shows the first three items and folds the rest behind
// "··· N more" / "Show less"; and a footer with an Auto Approve countdown (a ring that drains over
// ten seconds, pauses while you hover or focus the card, and can be cancelled), View Plan / Hide
// Plan (unfolds the full plan, step by step), Reject, and Approve (⌘↵ or Ctrl+Enter). Once
// decided, the footer becomes a status line: approved, rejected, or expired (the agent stopped
// waiting). One part, PlanCard, driven by props.
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, CircleDashed, Download, Hourglass, ListBullets, ListChecks, MoreHorizontal, X } from "@/components/icons-kobra";
import { cn, DUR, EASE, useControllableState, useReducedMotion } from "./_shared";
import { Button } from "./button";
import { Shortcut } from "./kbd";

export type PlanStatus = "pending" | "approved" | "rejected" | "expired";

export interface PlanStep {
  title: string;
  detail?: ReactNode;
}

export interface PlanCardProps {
  title: string;
  description?: ReactNode;
  todos?: string[];
  /** The full plan, unfolded by View Plan. */
  steps?: PlanStep[];
  /** How many to-dos show before "N more" (default 3). */
  visibleTodos?: number;
  /** Seconds before it approves itself; 0 turns auto-approve off (default 10). */
  autoApprove?: number;
  status?: PlanStatus;
  defaultStatus?: PlanStatus;
  onStatusChange?: (status: PlanStatus) => void;
  onApprove?: () => void;
  onReject?: () => void;
  /** Replaces the default download (a Markdown file of the plan). */
  onDownload?: () => void;
  /** ⌘↵ / Ctrl+Enter approves while the card is hovered or focused (default true). */
  hotkey?: boolean;
  className?: string;
}

function planMarkdown({ title, description, todos = [], steps = [] }: Pick<PlanCardProps, "title" | "description" | "todos" | "steps">) {
  const lines = [`# ${title}`, ""];
  if (typeof description === "string") lines.push(description, "");
  if (todos.length) lines.push("## To-dos", ...todos.map((t) => `- [ ] ${t}`), "");
  if (steps.length) lines.push("## Plan", ...steps.map((s, i) => `${i + 1}. ${s.title}${typeof s.detail === "string" ? ` — ${s.detail}` : ""}`), "");
  return lines.join("\n");
}

/** The draining ring: full at the start, empty at zero. Hover or focus shows a cancel cross. */
function Countdown({ seconds, total, paused, onCancel }: { seconds: number; total: number; paused: boolean; onCancel: () => void }) {
  const r = 6.5;
  const c = 2 * Math.PI * r;
  const shown = Math.max(0, Math.ceil(seconds));
  return (
    <span className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
      <button
        type="button"
        onClick={onCancel}
        aria-label="Cancel auto approval"
        title="Cancel auto approval"
        data-sound="tap"
        className="group/cd relative grid size-6 shrink-0 place-items-center rounded-full outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/25"
      >
        <svg viewBox="0 0 16 16" className="size-4 transition-opacity duration-150 group-hover/cd:opacity-0 group-focus-visible/cd:opacity-0" aria-hidden>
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
            strokeDashoffset={c * (1 - Math.max(0, seconds) / total)}
            transform="rotate(-90 8 8)"
            className="text-success transition-[stroke-dashoffset] duration-100 ease-linear"
          />
        </svg>
        <X weight="bold" className="absolute size-3 text-foreground opacity-0 transition-opacity duration-150 group-hover/cd:opacity-100 group-focus-visible/cd:opacity-100" />
      </button>
      <span className="truncate">
        {paused ? "Paused · approves in " : "Auto Approve in "}
        <span className="font-mono text-foreground tabular-nums">{shown}s</span>
      </span>
    </span>
  );
}

export function PlanCard({
  title,
  description,
  todos = [],
  steps = [],
  visibleTodos = 3,
  autoApprove = 10,
  status,
  defaultStatus = "pending",
  onStatusChange,
  onApprove,
  onReject,
  onDownload,
  hotkey = true,
  className,
}: PlanCardProps) {
  const reduced = useReducedMotion();
  const [state, setState] = useControllableState<PlanStatus>({ value: status, defaultValue: defaultStatus, onChange: onStatusChange });
  const [showAll, setShowAll] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [autoOn, setAutoOn] = useState(autoApprove > 0);
  const [left, setLeft] = useState(autoApprove);
  const [hover, setHover] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const planId = useId();
  const todosId = useId();
  const pending = state === "pending";
  const paused = hover || focusWithin;

  const approve = useCallback(() => {
    setState("approved");
    onApprove?.();
  }, [setState, onApprove]);
  const reject = () => {
    setState("rejected");
    onReject?.();
  };

  // Restart the countdown whenever the card goes back to pending (the demo's replay).
  const ticking = useRef(false);
  useEffect(() => {
    ticking.current = false;
    if (pending) {
      setLeft(autoApprove);
      setAutoOn(autoApprove > 0);
    }
  }, [pending, autoApprove]);

  const approveRef = useRef(approve);
  approveRef.current = approve;
  useEffect(() => {
    if (!pending || !autoOn || paused) return;
    let last = performance.now();
    const t = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      ticking.current = true;
      setLeft((s) => Math.max(0, s - dt));
    }, 100);
    return () => window.clearInterval(t);
  }, [pending, autoOn, paused]);

  useEffect(() => {
    if (pending && autoOn && left <= 0 && ticking.current) {
      ticking.current = false;
      approveRef.current();
    }
  }, [pending, autoOn, left]);

  useEffect(() => {
    if (!pending || !hotkey || !(hover || focusWithin)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.repeat) {
        e.preventDefault();
        approveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, hotkey, hover, focusWithin]);

  const download = () => {
    if (onDownload) return onDownload();
    const url = URL.createObjectURL(new Blob([planMarkdown({ title, description, todos, steps })], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "plan"}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const hidden = Math.max(0, todos.length - visibleTodos);
  const fold = { duration: reduced ? 0 : DUR.slow, ease: EASE };

  return (
    <section
      data-slot="plan-card"
      data-status={state}
      aria-label={`Plan: ${title}`}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocusWithin(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setFocusWithin(false)}
      className={cn("w-full max-w-lg min-w-0 rounded-2xl border bg-card p-4 text-card-foreground sm:p-5", className)}
    >
      <header className="flex items-center gap-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-chart-5/14 text-chart-5 k-raise">
          <ListChecks weight="bold" className="size-4" />
        </span>
        <h3 className="min-w-0 flex-1 truncate text-[17px] leading-tight font-medium tracking-tight" title={title}>
          {title}
        </h3>
        <button
          type="button"
          onClick={download}
          aria-label="Download the plan"
          title="Download the plan"
          data-sound="tap"
          className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25"
        >
          <Download className="size-4" />
        </button>
      </header>

      {description && <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{description}</p>}

      {todos.length > 0 && (
        <div className="mt-4 rounded-xl bg-muted/60 p-3">
          <div className="flex items-center gap-2">
            <ListBullets className="size-4 text-muted-foreground" />
            <span className="text-[15px] font-medium">To-dos</span>
            <span className="ms-auto pe-1 font-mono text-[13px] text-muted-foreground tabular-nums">{todos.length}</span>
          </div>
          <ul id={todosId} className="mt-2.5 space-y-2">
            {todos.slice(0, visibleTodos).map((t) => (
              <Todo key={t} done={state === "approved"} text={t} />
            ))}
            <AnimatePresence initial={false}>
              {showAll &&
                todos.slice(visibleTodos).map((t) => (
                  <motion.li key={t} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={fold} className="overflow-hidden">
                    <TodoRow done={state === "approved"} text={t} />
                  </motion.li>
                ))}
            </AnimatePresence>
            {hidden > 0 && (
              <li>
                <button
                  type="button"
                  aria-expanded={showAll}
                  aria-controls={todosId}
                  data-sound={showAll ? "close" : "open"}
                  onClick={() => setShowAll((s) => !s)}
                  className="-mx-1 flex items-center gap-2.5 rounded-md px-1 text-[15px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25"
                >
                  <MoreHorizontal weight="bold" className="size-4 text-tertiary" />
                  {showAll ? "Show less" : `${hidden} more`}
                </button>
              </li>
            )}
          </ul>
        </div>
      )}

      <AnimatePresence initial={false}>
        {planOpen && steps.length > 0 && (
          <motion.div id={planId} key="plan" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={fold} className="overflow-hidden">
            <ol className="mt-4 max-h-64 space-y-3 overflow-y-auto border-s border-border ps-4">
              {steps.map((s, i) => (
                <li key={i} className="relative">
                  <span className="absolute -start-[1.6rem] top-0 grid size-5 place-items-center rounded-full bg-card font-mono text-[11px] text-muted-foreground ring-1 ring-border">{i + 1}</span>
                  <p className="text-sm font-medium text-foreground">{s.title}</p>
                  {s.detail && <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{s.detail}</p>}
                </li>
              ))}
            </ol>
          </motion.div>
        )}
      </AnimatePresence>

      <footer className="mt-4 flex min-h-9 flex-wrap items-center gap-x-3 gap-y-3">
        <AnimatePresence initial={false} mode="popLayout">
          {pending ? (
            <motion.div key="pending" className="flex w-full flex-wrap items-center gap-x-3 gap-y-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DUR.fast }}>
              {autoOn ? (
                <Countdown seconds={left} total={autoApprove} paused={paused} onCancel={() => setAutoOn(false)} />
              ) : (
                <span className="text-[13px] text-muted-foreground">Waiting for you</span>
              )}
              <span className="ms-auto flex flex-wrap items-center justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={reject}>
                  Reject
                </Button>
                {steps.length > 0 && (
                  <Button variant="secondary" size="sm" aria-expanded={planOpen} aria-controls={planId} onClick={() => setPlanOpen((o) => !o)} className="min-w-[5.75rem]">
                    {planOpen ? "Hide Plan" : "View Plan"}
                  </Button>
                )}
                <Button size="sm" onClick={approve} aria-keyshortcuts="Meta+Enter Control+Enter" className="pe-1.5">
                  Approve
                  <Shortcut keys="mod+enter" size="sm" className="ms-0.5 [&_kbd]:bg-primary-foreground/15 [&_kbd]:text-primary-foreground [&_kbd]:shadow-none" />
                </Button>
              </span>
            </motion.div>
          ) : (
            <motion.div
              key={state}
              role="status"
              className="flex w-full flex-wrap items-center gap-x-3 gap-y-2"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: DUR.base, ease: EASE }}
            >
              <StatusLine status={state} count={todos.length} />
              <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setState("pending")}>
                {state === "expired" ? "Ask again" : "Undo"}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </footer>
    </section>
  );
}

function StatusLine({ status, count }: { status: PlanStatus; count: number }) {
  if (status === "approved")
    return (
      <span className="flex items-center gap-2 text-[13px] text-foreground">
        <span className="grid size-5 place-items-center rounded-full bg-success text-primary-foreground">
          <Check weight="bold" className="size-3" />
        </span>
        Approved. Working through {count} to-do{count === 1 ? "" : "s"}.
      </span>
    );
  if (status === "rejected")
    return (
      <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
        <span className="grid size-5 place-items-center rounded-full bg-destructive-subtle text-destructive">
          <X weight="bold" className="size-3" />
        </span>
        Rejected. The agent won't run this plan.
      </span>
    );
  return (
    <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
      <span className="grid size-5 place-items-center rounded-full bg-warning-subtle text-warning">
        <Hourglass weight="bold" className="size-3" />
      </span>
      Expired. Nobody answered, so the agent stopped waiting.
    </span>
  );
}

function TodoRow({ text, done }: { text: string; done: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 text-[15px]">
      {done ? <Check weight="bold" className="size-4 shrink-0 text-success" /> : <CircleDashed className="size-4 shrink-0 text-tertiary" />}
      <span className="truncate text-muted-foreground" title={text}>
        {text}
      </span>
    </div>
  );
}

function Todo(props: { text: string; done: boolean }) {
  return (
    <li>
      <TodoRow {...props} />
    </li>
  );
}
