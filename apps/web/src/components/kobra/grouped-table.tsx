// Grouped Table (Kobra): issues grouped by status, in a table whose columns glide into each row
// as it narrows. Groups (In Review, In Progress, Todo, Done…) carry a status glyph, a count, an
// add button and a collapse chevron, and open and close with a height animation. Rows show
// priority bars, the title, a pull request chip (open / draft / merged / closed), a label with a
// coloured dot, points, a date and the assignees. The table measures itself (ResizeObserver): at
// full width every field has a column; narrower, the label and then the PR, points and date leave
// their columns and settle under the title as inline metadata (a motion layout glide when
// `animated`), so nothing scrolls sideways even at 375px. `resizable` adds a drag handle (and
// arrow keys) on the right edge to try it; `toolbar` sits above the groups (GroupedTableToolbar
// gives Kobra's Overview / Activity / Issues tabs).
import { useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { CalendarDots, ChevronDown, GitMerge, GitPullRequest, Plus, Tag, Triangle, type IconComponent } from "@/components/icons-kobra";
import { cn, DUR, EASE, initials, useControllableState, useReducedMotion } from "./_shared";

/* --------------------------------------------------------------------------------- types */

export type IssueStatus = "backlog" | "todo" | "in-progress" | "in-review" | "done" | "canceled";
export type IssuePriority = "urgent" | "high" | "medium" | "low" | "none";
export type PullState = "open" | "draft" | "merged" | "closed";

export interface GroupedTableIssue {
  id: string;
  title: string;
  priority?: IssuePriority;
  pr?: { number: number; state: PullState; href?: string };
  /** `color` is any CSS colour; use tokens, e.g. "var(--chart-1)". */
  label?: { name: string; color?: string };
  points?: number;
  /** ISO date (YYYY-MM-DD) or a Date. */
  due?: string | Date;
  assignees?: { name: string; avatar?: string }[];
}

export interface GroupedTableGroup {
  status: IssueStatus;
  /** Defaults to the status name ("In Review"). */
  label?: string;
  issues: GroupedTableIssue[];
  /** Start collapsed with `false`. */
  defaultOpen?: boolean;
}

export interface GroupedTableProps extends Omit<ComponentProps<"div">, "children"> {
  groups: GroupedTableGroup[];
  toolbar?: ReactNode;
  /** A handle on the right edge that resizes the table (drag, or arrow keys). */
  resizable?: boolean;
  /** Glide the fields between columns and rows, and animate collapsing groups. */
  animated?: boolean;
  onAdd?: (status: IssueStatus) => void;
}

const STATUS_LABEL: Record<IssueStatus, string> = {
  backlog: "Backlog",
  todo: "Todo",
  "in-progress": "In Progress",
  "in-review": "In Review",
  done: "Done",
  canceled: "Canceled",
};

/* ------------------------------------------------------------------------------- glyphs */

export function StatusIcon({ status, className }: { status: IssueStatus; className?: string }) {
  const tone = {
    backlog: "text-tertiary",
    todo: "text-muted-foreground",
    "in-progress": "text-running",
    "in-review": "text-info",
    done: "text-success",
    canceled: "text-tertiary",
  }[status];
  const frac = status === "in-progress" ? 0.5 : status === "in-review" ? 0.75 : 0;
  const C = 2 * Math.PI * 2.5;
  return (
    <svg data-slot="grouped-table-status" viewBox="0 0 14 14" role="img" aria-label={STATUS_LABEL[status]} className={cn("size-3.5 shrink-0", tone, className)}>
      {status === "done" || status === "canceled" ? (
        <>
          <circle cx="7" cy="7" r="6.5" fill="currentColor" />
          <path
            d={status === "done" ? "M4.3 7.2l1.8 1.8 3.6-3.8" : "M5 5l4 4M9 5l-4 4"}
            fill="none"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ stroke: "var(--card)" }}
          />
        </>
      ) : (
        <>
          <circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray={status === "backlog" ? "1.6 1.9" : undefined} />
          {frac ? <circle cx="7" cy="7" r="2.5" fill="none" stroke="currentColor" strokeWidth="5" strokeDasharray={`${frac * C} ${C}`} transform="rotate(-90 7 7)" /> : null}
        </>
      )}
    </svg>
  );
}

export function PriorityIcon({ priority = "none", className }: { priority?: IssuePriority; className?: string }) {
  const label = priority === "none" ? "No priority" : `${priority[0]!.toUpperCase()}${priority.slice(1)} priority`;
  if (priority === "urgent") {
    return (
      <svg data-slot="grouped-table-priority" viewBox="0 0 14 14" role="img" aria-label={label} className={cn("size-3.5 shrink-0 text-warning", className)}>
        <rect x="1" y="1" width="12" height="12" rx="3" fill="currentColor" />
        <path d="M7 3.8v3.8M7 9.9v.1" fill="none" strokeWidth="1.6" strokeLinecap="round" style={{ stroke: "var(--card)" }} />
      </svg>
    );
  }
  if (priority === "none") {
    return (
      <svg data-slot="grouped-table-priority" viewBox="0 0 14 14" role="img" aria-label={label} className={cn("size-3.5 shrink-0 text-tertiary", className)}>
        {[2.5, 6, 9.5].map((x) => (
          <rect key={x} x={x} y="6.25" width="2" height="1.5" rx="0.75" fill="currentColor" />
        ))}
      </svg>
    );
  }
  const filled = { low: 1, medium: 2, high: 3 }[priority];
  return (
    <svg data-slot="grouped-table-priority" viewBox="0 0 14 14" role="img" aria-label={label} className={cn("size-3.5 shrink-0 text-muted-foreground", className)}>
      {[4, 7, 10].map((h, i) => (
        <rect key={h} x={1.5 + i * 4} y={12 - h} width="2.6" height={h} rx="1" fill="currentColor" opacity={i < filled ? 1 : 0.28} />
      ))}
    </svg>
  );
}

const PR_TONE: Record<PullState, string> = { open: "text-success", draft: "text-tertiary", merged: "text-chart-4", closed: "text-destructive" };

function PullChip({ pr }: { pr: NonNullable<GroupedTableIssue["pr"]> }) {
  const Icon = pr.state === "merged" ? GitMerge : GitPullRequest;
  const body = (
    <>
      <Icon weight="bold" className={cn("size-3.5", PR_TONE[pr.state])} />
      <span className="sr-only">Pull request </span>#{pr.number}
      <span className="sr-only">, {pr.state}</span>
    </>
  );
  const cls = "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border border-border px-2 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums";
  return pr.href ? (
    <a href={pr.href} className={cn(cls, "outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40")}>
      {body}
    </a>
  ) : (
    <span className={cls}>{body}</span>
  );
}

function LabelChip({ label }: { label: NonNullable<GroupedTableIssue["label"]> }) {
  return (
    <span className="inline-flex h-6 max-w-full min-w-0 shrink-0 items-center gap-1.5 rounded-full border border-border px-2 text-[13px] whitespace-nowrap text-muted-foreground">
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: label.color ?? "var(--chart-3)" }} />
      <span className="truncate" title={label.name}>
        {label.name}
      </span>
    </span>
  );
}

function Points({ n }: { n: number }) {
  return (
    <span className="inline-flex h-6 items-center gap-1 text-[13px] text-muted-foreground tabular-nums">
      <span className="sr-only">
        {n} {n === 1 ? "point" : "points"}
      </span>
      <Triangle weight="bold" className="size-3" />
      <span aria-hidden="true">{n}</span>
    </span>
  );
}

const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
function Due({ value }: { value: string | Date }) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return (
    <time dateTime={d.toISOString().slice(0, 10)} className="inline-flex h-6 items-center text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
      {shortDate.format(d)}
    </time>
  );
}

function Face({ name, avatar, z }: { name: string; avatar?: string; z: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="relative -ms-1.5 inline-flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-[8px] font-semibold text-foreground-2 ring-2 ring-card first:ms-0" style={{ zIndex: z }}>
      {avatar && !failed ? <img src={avatar} alt="" loading="lazy" className="size-full object-cover" onError={() => setFailed(true)} /> : initials(name)}
    </span>
  );
}

function People({ people = [] }: { people?: { name: string; avatar?: string }[] }) {
  if (!people.length) {
    return <span role="img" aria-label="Unassigned" className="size-5 rounded-full border border-dashed border-strong" />;
  }
  const shown = people.slice(0, 3);
  const extra = people.length - shown.length;
  return (
    <span className="flex items-center">
      <span className="sr-only">Assigned to {people.map((p) => p.name).join(", ")}</span>
      <span aria-hidden="true" className="flex items-center">
        {shown.map((p, i) => (
          <Face key={p.name + i} name={p.name} avatar={p.avatar} z={shown.length - i} />
        ))}
        {extra > 0 ? <span className="ms-1 text-[11px] text-muted-foreground tabular-nums">+{extra}</span> : null}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------------------ toolbar */

export interface GroupedTableToolbarProps extends Omit<ComponentProps<"div">, "defaultValue"> {
  tabs?: string[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (tab: string) => void;
  /** Actions on the right. */
  children?: ReactNode;
}

export function GroupedTableToolbar({ tabs = ["Overview", "Activity", "Issues"], value, defaultValue, onValueChange, className, children, ...props }: GroupedTableToolbarProps) {
  const [tab, setTab] = useControllableState({ value, defaultValue: defaultValue ?? tabs[tabs.length - 1] ?? "", onChange: onValueChange });
  const id = useId();
  const reduced = useReducedMotion();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const j = (next + tabs.length) % tabs.length;
    setTab(tabs[j]!);
    refs.current[j]?.focus();
  };
  return (
    <div data-slot="grouped-table-toolbar" className={cn("flex shrink-0 items-center gap-1.5 px-3 pt-3 pb-2", className)} {...props}>
      <div role="tablist" aria-label="Views" className="relative inline-flex min-w-0 overflow-x-auto rounded-full text-[13px]">
        {tabs.map((t, i) => {
          const on = t === tab;
          return (
            <button
              key={t}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="tab"
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              data-sound="select"
              onClick={() => setTab(t)}
              onKeyDown={(e) => onKey(e, i)}
              className={cn(
                "relative flex-none rounded-full px-3 py-1.5 whitespace-nowrap outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring/40",
                on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {on ? (
                <motion.span
                  layoutId={`${id}-tab`}
                  aria-hidden="true"
                  className="absolute inset-0 -z-0 rounded-full bg-muted"
                  transition={reduced ? { duration: 0 } : { duration: DUR.base, ease: EASE }}
                />
              ) : null}
              <span className="relative">{t}</span>
            </button>
          );
        })}
      </div>
      {children ? <div className="ms-auto flex items-center gap-1">{children}</div> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------------- table */

type Mode = "wide" | "mid" | "narrow";
type Piece = "pr" | "label" | "points" | "due";

const TEMPLATE: Record<Mode, string> = {
  wide: "1rem minmax(0,1fr) 5.25rem 8rem 2.5rem 3.5rem 3.75rem",
  mid: "1rem minmax(0,1fr) 5.25rem 2.5rem 3.5rem 3.75rem",
  narrow: "1rem minmax(0,1fr) auto",
};
const COLUMN_PIECES: Record<Mode, Piece[]> = { wide: ["pr", "label", "points", "due"], mid: ["pr", "points", "due"], narrow: [] };
const META_PIECES: Record<Mode, Piece[]> = { wide: [], mid: ["label"], narrow: ["pr", "label", "points", "due"] };
const PIECE_NAME: Record<Piece, string> = { pr: "Pull request", label: "Label", points: "Estimate", due: "Due" };
const PIECE_ICON: Record<Piece, IconComponent> = { pr: GitPullRequest, label: Tag, points: Triangle, due: CalendarDots };

function PieceIcon({ piece }: { piece: Piece }) {
  const Icon = PIECE_ICON[piece];
  return (
    <span role="img" aria-label={PIECE_NAME[piece]} title={PIECE_NAME[piece]} className="flex">
      <Icon className="size-4" />
    </span>
  );
}

/** A field that glides between its column and the row's metadata line when the layout mode changes. */
function Glide({ id, on, mode, className, children }: { id: string; on: boolean; mode: Mode; className?: string; children: ReactNode }) {
  return on ? (
    <motion.span layoutId={id} layout="position" layoutDependency={mode} transition={{ duration: DUR.base, ease: EASE }} className={className}>
      {children}
    </motion.span>
  ) : (
    <span className={className}>{children}</span>
  );
}

function modeFor(w: number): Mode {
  return w >= 760 ? "wide" : w >= 600 ? "mid" : "narrow";
}

export function GroupedTable({ groups, toolbar, resizable = true, animated = true, onAdd, className, style, ...props }: GroupedTableProps) {
  const uid = useId();
  const reduced = useReducedMotion();
  const glide = animated && !reduced;
  const outer = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [cw, setCw] = useState(0);
  const [avail, setAvail] = useState(0);
  const [width, setWidth] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; w: number } | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries(groups.map((g) => [g.status, g.defaultOpen !== false])));

  useEffect(() => {
    const c = card.current;
    const o = outer.current;
    if (!c || !o) return;
    setCw(c.clientWidth);
    setAvail(o.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      setCw(c.clientWidth);
      setAvail(o.clientWidth);
    });
    ro.observe(c);
    ro.observe(o);
    return () => ro.disconnect();
  }, []);

  const mode = modeFor(cw || 800);
  const MIN = 300;
  const current = Math.min(width ?? avail, avail);
  const setClamped = (w: number) => setWidth(Math.round(Math.max(MIN, Math.min(avail, w))));

  const piece = (p: Piece, issue: GroupedTableIssue): ReactNode => {
    if (p === "pr") return issue.pr ? <PullChip pr={issue.pr} /> : null;
    if (p === "label") return issue.label ? <LabelChip label={issue.label} /> : null;
    if (p === "points") return issue.points !== undefined ? <Points n={issue.points} /> : null;
    return issue.due ? <Due value={issue.due} /> : null;
  };

  return (
    <div ref={outer} data-slot="grouped-table-frame" className="relative w-full min-w-0">
      <div
        ref={card}
        data-slot="grouped-table"
        data-mode={mode}
        data-resizing={dragging || undefined}
        className={cn("relative flex max-h-[34rem] max-w-full flex-col rounded-xl border border-border bg-card text-sm text-foreground data-[resizing]:select-none", className)}
        style={{ width: width === null ? "100%" : current, ...style }}
        {...props}
      >
        <LayoutGroup id={uid}>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[inherit]">
            {toolbar}
            <motion.div layoutScroll data-slot="grouped-table-scroller" className={cn("min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-1.5 pb-1.5", !toolbar && "pt-1.5", resizable && "pe-3")}>
              {groups.length === 0 ? (
                <div className="flex flex-col items-center gap-1 px-6 py-14 text-center">
                  <p className="font-medium">No issues</p>
                  <p className="text-[13px] text-muted-foreground">Issues you create, or pull in from GitHub, land here grouped by status.</p>
                </div>
              ) : null}
              <div className="flex flex-col gap-1">
                {groups.map((g) => {
                  const label = g.label ?? STATUS_LABEL[g.status];
                  const isOpen = open[g.status] ?? g.defaultOpen !== false;
                  const panelId = `${uid}-${g.status}`;
                  const toggle = () => setOpen((o) => ({ ...o, [g.status]: !isOpen }));
                  return (
                    <section key={g.status} aria-label={label} data-slot="grouped-table-group" data-open={isOpen || undefined}>
                      <div
                        className="group/header sticky top-0 z-10 grid h-9 items-center gap-x-3 rounded-lg bg-muted px-3"
                        style={{ gridTemplateColumns: TEMPLATE[mode] }}
                        onClick={(e) => {
                          if (e.target === e.currentTarget) toggle();
                        }}
                      >
                        <span className="flex justify-center">
                          <StatusIcon status={g.status} />
                        </span>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          data-sound={isOpen ? "close" : "open"}
                          onClick={toggle}
                          className="-ms-2 flex min-w-0 items-center gap-2 self-stretch justify-self-start rounded-md px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                        >
                          <span className="truncate font-medium">{label}</span>
                          <span className="rounded-full bg-foreground/5 px-1.5 text-xs leading-5 text-muted-foreground tabular-nums">{g.issues.length}</span>
                        </button>
                        {COLUMN_PIECES[mode].map((p) => (
                          <Glide key={p} id={`h-${g.status}-${p}`} on={glide} mode={mode} className="flex text-tertiary">
                            <PieceIcon piece={p} />
                          </Glide>
                        ))}
                        <span className="flex items-center justify-end gap-1">
                          {onAdd ? (
                            <button
                              type="button"
                              aria-label={`Add an issue to ${label}`}
                              data-sound="tap"
                              onClick={() => onAdd(g.status)}
                              className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground opacity-0 outline-none transition-opacity duration-150 group-hover/header:opacity-100 hover:bg-foreground/5 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/40 pointer-coarse:opacity-100"
                            >
                              <Plus className="size-4" />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            tabIndex={-1}
                            aria-hidden="true"
                            onClick={toggle}
                            className="grid size-5 place-items-center text-muted-foreground"
                          >
                            <ChevronDown weight="bold" className={cn("size-3.5 transition-transform duration-200 motion-reduce:transition-none", !isOpen && "-rotate-90")} />
                          </button>
                        </span>
                      </div>
                      <AnimatePresence initial={false}>
                        {isOpen ? (
                          <motion.div
                            key="panel"
                            id={panelId}
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: glide ? DUR.base : 0, ease: EASE }}
                            className="overflow-hidden"
                          >
                            {g.issues.length === 0 ? (
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-9 py-3 text-[13px] text-muted-foreground">
                                <span>No issues in {label}.</span>
                                {onAdd ? (
                                  <button type="button" data-sound="tap" onClick={() => onAdd(g.status)} className="rounded font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40">
                                    Add one
                                  </button>
                                ) : null}
                              </div>
                            ) : (
                              <ul role="list" className="py-1">
                                {g.issues.map((issue) => {
                                  const meta = META_PIECES[mode].filter((p) => piece(p, issue) !== null);
                                  return (
                                    <li key={issue.id}>
                                      <div
                                        data-slot="grouped-table-row"
                                        className="grid items-start gap-x-3 rounded-lg px-3 transition-colors duration-150 hover:bg-muted/50"
                                        style={{ gridTemplateColumns: TEMPLATE[mode] }}
                                      >
                                        <span className="flex h-10 items-center justify-center">
                                          <PriorityIcon priority={issue.priority} />
                                        </span>
                                        <div className="min-w-0 py-2.5">
                                          <Glide id={`${issue.id}-title`} on={glide} mode={mode} className="block leading-5 text-pretty break-words">
                                            {issue.title}
                                          </Glide>
                                          {meta.length ? (
                                            <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                                              {meta.map((p) => (
                                                <Glide key={p} id={`${issue.id}-${p}`} on={glide} mode={mode} className="flex min-w-0">
                                                  {piece(p, issue)}
                                                </Glide>
                                              ))}
                                            </span>
                                          ) : null}
                                        </div>
                                        {COLUMN_PIECES[mode].map((p) => (
                                          <span key={p} className="flex h-10 min-w-0 items-center">
                                            {piece(p, issue) ? (
                                              <Glide id={`${issue.id}-${p}`} on={glide} mode={mode} className="flex min-w-0">
                                                {piece(p, issue)}
                                              </Glide>
                                            ) : null}
                                          </span>
                                        ))}
                                        <span className="flex h-10 items-center justify-end">
                                          <People people={issue.assignees} />
                                        </span>
                                      </div>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </motion.div>
                        ) : null}
                      </AnimatePresence>
                    </section>
                  );
                })}
              </div>
            </motion.div>
          </div>
        </LayoutGroup>
        {resizable ? (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize the table"
            aria-valuenow={Math.round(current || cw)}
            aria-valuemin={MIN}
            aria-valuemax={Math.round(avail)}
            tabIndex={0}
            data-dragging={dragging || undefined}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, w: card.current?.offsetWidth ?? cw };
              setDragging(true);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (d) setClamped(d.w + (e.clientX - d.x));
            }}
            onPointerUp={() => {
              drag.current = null;
              setDragging(false);
            }}
            onPointerCancel={() => {
              drag.current = null;
              setDragging(false);
            }}
            onDoubleClick={() => setWidth(null)}
            onKeyDown={(e) => {
              const base = card.current?.offsetWidth ?? cw;
              const step = e.shiftKey ? 64 : 16;
              const next = { ArrowLeft: base - step, ArrowRight: base + step, Home: MIN, End: avail }[e.key];
              if (next !== undefined) {
                e.preventDefault();
                setClamped(next);
              }
            }}
            className="group/resize absolute inset-y-0 end-0 z-20 grid w-3 cursor-col-resize touch-none place-items-center rounded-e-xl outline-none pointer-coarse:w-5"
          >
            <span
              aria-hidden="true"
              className="h-8 w-1 rounded-full bg-strong transition-[background-color,height] duration-150 group-hover/resize:h-12 group-hover/resize:bg-muted-foreground group-focus-visible/resize:h-12 group-focus-visible/resize:bg-ring group-data-[dragging]/resize:h-12 group-data-[dragging]/resize:bg-foreground motion-reduce:transition-none"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
