// Task List (Kobra): the task list an agent works through. A header with a progress ring, the
// title, a done / total count and a chevron that collapses the list. Rows are done (a filled
// check, struck through and muted), current (an arrow-in-circle, the verb in full ink and the
// rest shimmering, with a percentage chip) or pending (a dashed circle). When everything is done
// the ring settles into a green check. Two parts: TaskList and TaskListItem; the header counts
// the items you pass, so there's no separate total to keep in sync.
import { Children, createContext, isValidElement, useContext, useId, useRef, type ReactElement, type ReactNode } from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { ArrowCircleRight, Check, ChevronDown } from "@/components/icons-kobra";
import { cn, DUR, EASE, useControllableState, useReducedMotion } from "./_shared";

export type TaskStatus = "pending" | "active" | "done";

const LiveContext = createContext(true);

/* ---------------------------------------------------------------- glyphs */

function ProgressRing({ value, total }: { value: number; total: number }) {
  const reduced = useReducedMotion();
  const complete = total > 0 && value >= total;
  const r = 6.25;
  const c = 2 * Math.PI * r;
  const frac = total ? value / total : 0;
  return (
    <span className="relative grid size-4 shrink-0 place-items-center" aria-hidden>
      <AnimatePresence initial={false} mode="popLayout">
        {complete ? (
          <motion.span
            key="done"
            className="grid size-4 place-items-center rounded-full bg-success text-primary-foreground"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.5 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, scale: [0.5, 1.15, 1] }}
            exit={{ opacity: 0 }}
            transition={{ duration: DUR.slow, ease: EASE }}
          >
            <Check weight="bold" className="size-2.5" />
          </motion.span>
        ) : (
          <motion.svg key="ring" viewBox="0 0 16 16" className="size-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <circle cx="8" cy="8" r={r} fill="none" strokeWidth="1.75" style={{ stroke: "var(--border-strong)" }} />
            <circle
              cx="8"
              cy="8"
              r={r}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeDasharray={c}
              strokeDashoffset={c * (1 - frac)}
              transform="rotate(-90 8 8)"
              className="text-foreground transition-[stroke-dashoffset] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
            />
          </motion.svg>
        )}
      </AnimatePresence>
    </span>
  );
}

function StatusGlyph({ status }: { status: TaskStatus }) {
  const reduced = useReducedMotion();
  const label = status === "done" ? "Done" : status === "active" ? "In progress" : "Not started";
  return (
    <span role="img" aria-label={label} className="relative mt-[3px] grid size-3.5 shrink-0 place-items-center">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={status}
          className="grid size-3.5 place-items-center"
          initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.4 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.4 }}
          transition={{ duration: DUR.base, ease: EASE }}
        >
          {status === "done" ? (
            <span className="grid size-3.5 place-items-center rounded-full bg-muted-foreground text-card">
              <Check weight="bold" className="size-2" />
            </span>
          ) : status === "active" ? (
            <ArrowCircleRight weight="bold" className="size-[15px] text-foreground" />
          ) : (
            <svg viewBox="0 0 16 16" className="size-3.5 text-tertiary" fill="none">
              <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.4" strokeDasharray="1.6 2.4" strokeLinecap="round" />
            </svg>
          )}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/* ---------------------------------------------------------------- item */

export interface TaskListItemProps {
  status?: TaskStatus;
  /** 0–100, shown as a chip on the current task. */
  progress?: number;
  children: ReactNode;
  className?: string;
}

export function TaskListItem({ status = "pending", progress, children, className }: TaskListItemProps) {
  const live = useContext(LiveContext);
  const active = status === "active";
  let label: ReactNode = children;
  if (active && typeof children === "string") {
    const space = children.indexOf(" ");
    const verb = space === -1 ? children : children.slice(0, space);
    const rest = space === -1 ? "" : children.slice(space);
    label = (
      <>
        <span className="font-medium text-foreground">{verb}</span>
        {rest && <span className={cn("text-muted-foreground", live && "k-shimmer-text")}>{rest}</span>}
      </>
    );
  }
  return (
    <li data-slot="task-list-item" data-status={status} aria-current={active ? "step" : undefined} className={cn("flex items-start gap-3 py-[3px]", className)}>
      <StatusGlyph status={status} />
      <span
        className={cn(
          "min-w-0 flex-1 text-sm leading-5 [overflow-wrap:anywhere] decoration-1 transition-[color,text-decoration-color] duration-250",
          status === "done" ? "text-muted-foreground line-through decoration-muted-foreground/70" : "decoration-transparent",
          status === "pending" && "text-muted-foreground",
        )}
      >
        {label}
      </span>
      {active && progress !== undefined && (
        <span className="mt-px shrink-0 rounded-md bg-muted px-1.5 font-mono text-[11px] leading-[18px] text-muted-foreground tabular-nums">
          {Math.round(progress)}%<span className="sr-only"> complete</span>
        </span>
      )}
    </li>
  );
}

/* ---------------------------------------------------------------- list */

export interface TaskListProps {
  children?: ReactNode;
  title?: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Shown when there are no tasks. */
  empty?: ReactNode;
  className?: string;
}

export function TaskList({ children, title = "Tasks", open, defaultOpen = true, onOpenChange, empty = "No tasks yet. The agent adds them as it plans.", className }: TaskListProps) {
  const reduced = useReducedMotion();
  const [isOpen, setOpen] = useControllableState({ value: open, defaultValue: defaultOpen, onChange: onOpenChange });
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "100px" });
  const id = useId();
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<TaskListItemProps>[];
  const total = items.length;
  const done = items.filter((c) => c.props.status === "done").length;
  const allDone = total > 0 && done === total;

  return (
    <div ref={ref} data-slot="task-list" data-open={isOpen || undefined} className={cn("w-full max-w-md min-w-0 rounded-xl border bg-card text-card-foreground", className)}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={id}
        data-sound={isOpen ? "close" : "open"}
        onClick={() => setOpen(!isOpen)}
        className="flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/25"
      >
        <ProgressRing value={done} total={total} />
        <span className="min-w-0 flex-1 truncate text-sm leading-5 font-medium text-foreground">{title}</span>
        <span className={cn("flex shrink-0 items-center gap-1.5 font-mono text-[13px] leading-5 tabular-nums", allDone ? "text-success" : "text-muted-foreground")}>
          <span aria-live="polite">
            {done}/{total}
            <span className="sr-only"> done</span>
          </span>
          <ChevronDown weight="bold" className={cn("size-3.5 transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none", isOpen && "rotate-180")} />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            id={id}
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduced ? 0 : DUR.base, ease: EASE }}
            className="overflow-hidden"
          >
            <LiveContext.Provider value={inView && !reduced}>
              {total === 0 ? (
                <p className="-mt-1 px-3.5 pb-3 ps-[2.625rem] text-sm text-muted-foreground">{empty}</p>
              ) : (
                <ul className="-mt-1 max-h-72 overflow-y-auto px-3.5 pb-2.5">{children}</ul>
              )}
            </LiveContext.Provider>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
