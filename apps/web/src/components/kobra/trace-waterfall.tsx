// Trace Waterfall (Kobra): a live trace of an agent run, its spans unfolding on one timeline.
// A header with search (⌘F / Ctrl F focuses it while the pointer or focus is inside), six stat
// cells (Duration, Cost, Tokens, LLM calls, Tool calls, Errors), then a tree of steps beside a
// timeline: agent rows bold with their model and a chevron to fold their children, tool rows with
// their icon or logo, running rows dimmed with a spinner. Bars take their kind's chart colour; an
// agent's bar breaks into what it did itself (solid) and the time it spent waiting on its children
// (hatched), with hairline gaps. Connectors run from each parent down to its children, a now line
// with a dot marks the present while anything runs, labels read "3.6s · $0.12", and the slowest
// step wears a badge. Clicking a bar or a step's name opens its details (Radix Popover). Spans
// whose `start` is still ahead of `now` stay hidden, so advancing `now` plays the trace.
// `children` go in the footer beside the legend (playback controls). On phones the steps and the
// timeline scroll sideways inside the card.
import { useEffect, useMemo, useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { ArrowsLeftRight, ChevronDown, Hourglass, Search, Sparkle, TreeStructure, WarningCircle, Wrench, X } from "@/components/icons-kobra";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";
import { Spinner } from "./spinner";
import { Badge } from "./badge";
import { Shortcut } from "./kbd";

export type TraceSpanKind = "model" | "tool" | "wait" | "handoff" | "error";

export interface TraceSpan {
  id: string;
  parentId?: string | null;
  name: string;
  kind: TraceSpanKind;
  /** The model behind an agent or call ("Opus 5.5"). */
  model?: string;
  /** Extra context shown muted beside the name ("Linear pricing"). */
  meta?: string;
  /** Seconds from the start of the trace. */
  start: number;
  /** Seconds; leave it out (or past `now`) while the span runs. */
  end?: number;
  /** Dollars spent by this span itself (agents roll up their children). */
  cost?: number;
  tokens?: number;
  /** A logo or icon for the row; defaults to one per kind. */
  icon?: ReactNode;
}

export interface TraceWaterfallProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  spans: TraceSpan[];
  /** The present, in seconds from the start. */
  now: number;
  /** Footer controls beside the legend (playback speed, restart). */
  children?: ReactNode;
}

export const TRACE_KINDS: { kind: TraceSpanKind; label: string; colour: string }[] = [
  { kind: "model", label: "Model call", colour: "var(--chart-3)" },
  { kind: "tool", label: "Tool call", colour: "var(--chart-6)" },
  { kind: "wait", label: "Waiting", colour: "var(--muted-foreground)" },
  { kind: "handoff", label: "Handoff", colour: "var(--chart-4)" },
  { kind: "error", label: "Failed", colour: "var(--destructive)" },
];
const COLOUR = Object.fromEntries(TRACE_KINDS.map((k) => [k.kind, k.colour])) as Record<TraceSpanKind, string>;
const ICON: Record<TraceSpanKind, ReactNode> = {
  model: <Sparkle />,
  tool: <Wrench />,
  wait: <Hourglass />,
  handoff: <ArrowsLeftRight />,
  error: <WarningCircle className="text-destructive" />,
};

const solid = (c: string) => `color-mix(in oklab, ${c} 55%, transparent)`;
const hatch = (c: string) => `repeating-linear-gradient(-45deg, color-mix(in oklab, ${c} 50%, transparent) 0 1.5px, transparent 1.5px 5px), color-mix(in oklab, ${c} 10%, transparent)`;

export function formatDuration(s: number) {
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${String(Math.round(s - m * 60)).padStart(2, "0")}s`;
}
export function formatCost(v: number) {
  return v === 0 ? "$0.00" : v < 0.01 ? `$${v.toFixed(3)}` : `$${v.toFixed(2)}`;
}
export function formatTokens(n: number) {
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

function tickStep(domain: number) {
  for (const s of [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600]) if (domain / s <= 6) return s;
  return 1200;
}

interface Row {
  span: TraceSpan;
  depth: number;
  hasKids: boolean;
  parentRow: number | null;
}

export function TraceWaterfall({ spans, now, children, className, ...props }: TraceWaterfallProps) {
  const reduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const hovered = useRef(false);
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);

  // ⌘F / Ctrl F focuses the search while the trace has the pointer or focus.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "f") return;
      if (!hovered.current && !rootRef.current?.contains(document.activeElement)) return;
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const model = useMemo(() => {
    const visible = spans.filter((s) => s.start <= now);
    const endOf = (s: TraceSpan) => (s.end !== undefined && s.end <= now ? s.end : Math.max(s.start, now));
    const running = (s: TraceSpan) => s.end === undefined || s.end > now;
    const ids = new Set(visible.map((s) => s.id));
    const kids = new Map<string, TraceSpan[]>();
    const roots: TraceSpan[] = [];
    for (const s of [...visible].sort((a, b) => a.start - b.start)) {
      if (s.parentId && ids.has(s.parentId)) {
        if (!kids.has(s.parentId)) kids.set(s.parentId, []);
        kids.get(s.parentId)!.push(s);
      } else roots.push(s);
    }
    const byId = new Map(visible.map((s) => [s.id, s]));

    // Search keeps matches and their ancestors.
    const q = query.trim().toLowerCase();
    let keep: Set<string> | null = null;
    if (q) {
      keep = new Set();
      for (const s of visible) {
        if (`${s.name} ${s.model ?? ""} ${s.meta ?? ""}`.toLowerCase().includes(q)) {
          let cur: TraceSpan | undefined = s;
          while (cur && !keep.has(cur.id)) {
            keep.add(cur.id);
            cur = cur.parentId ? byId.get(cur.parentId) : undefined;
          }
        }
      }
    }

    const rows: Row[] = [];
    const walk = (s: TraceSpan, depth: number, parentRow: number | null) => {
      if (keep && !keep.has(s.id)) return;
      const children = kids.get(s.id) ?? [];
      const at = rows.length;
      rows.push({ span: s, depth, hasKids: children.length > 0, parentRow });
      if (!keep && collapsed.has(s.id)) return;
      children.forEach((c) => walk(c, depth + 1, at));
    };
    roots.forEach((r) => walk(r, 0, null));

    // Roll-ups and stats count finished work.
    const finished = visible.filter((s) => !running(s));
    const rollup = (s: TraceSpan): number => (running(s) ? 0 : (s.cost ?? 0)) + (kids.get(s.id) ?? []).reduce((n, c) => n + rollup(c), 0);
    const leaves = visible.filter((s) => !kids.has(s.id));
    const doneLeaves = leaves.filter((s) => !running(s));
    const slowest = doneLeaves.length >= 3 ? doneLeaves.reduce((a, b) => (b.end! - b.start > a.end! - a.start ? b : a)) : null;

    const whole = Math.max(now, ...spans.map((s) => s.end ?? s.start), 0.5);
    const domain = whole * 1.3;
    const step = tickStep(domain);
    const ticks: number[] = [];
    for (let t = 0; t < domain - step * 0.25; t += step) ticks.push(Number(t.toFixed(2)));

    return {
      visible,
      rows,
      kids,
      endOf,
      running,
      rollup,
      slowest,
      domain,
      ticks,
      live: visible.some(running) || (visible.length > 0 && now < whole),
      stats: {
        duration: visible.length ? Math.max(...visible.map(endOf)) - Math.min(...visible.map((s) => s.start)) : 0,
        cost: finished.reduce((n, s) => n + (s.cost ?? 0), 0),
        tokens: finished.reduce((n, s) => n + (s.tokens ?? 0), 0),
        llm: leaves.filter((s) => s.kind === "model").length,
        tools: leaves.filter((s) => s.kind === "tool").length,
        errors: visible.filter((s) => s.kind === "error").length,
      },
    };
  }, [spans, now, query, collapsed]);

  const pct = (t: number) => (t / model.domain) * 100;
  const ROW = 36;
  const noMatch = query.trim() !== "" && model.rows.length === 0;
  const stats: [string, string][] = [
    ["Duration", formatDuration(model.stats.duration)],
    ["Cost", formatCost(model.stats.cost)],
    ["Tokens", formatTokens(model.stats.tokens)],
    ["LLM calls", String(model.stats.llm)],
    ["Tool calls", String(model.stats.tools)],
    ["Errors", String(model.stats.errors)],
  ];
  const toggle = (id: string) =>
    setCollapsed((c) => {
      const n = new Set(c);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div
      ref={rootRef}
      data-slot="trace-waterfall"
      data-live={model.live || undefined}
      onPointerEnter={() => (hovered.current = true)}
      onPointerLeave={() => (hovered.current = false)}
      className={cn("@container/trace w-full min-w-0 overflow-hidden rounded-xl border border-border bg-card text-sm text-card-foreground", className)}
      {...props}
    >
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <span className="font-medium">Trace</span>
        <label className="ms-auto flex h-8 w-1/2 max-w-64 min-w-36 cursor-text items-center gap-2 rounded-lg border border-border bg-background ps-2.5 pe-1.5 text-muted-foreground transition-colors focus-within:border-strong hover:border-strong">
          <Search size={15} className="shrink-0" />
          <input
            ref={inputRef}
            type="search"
            aria-label="Search steps"
            placeholder="Search"
            spellCheck={false}
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && query && (e.preventDefault(), setQuery(""))}
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground max-sm:text-base [&::-webkit-search-cancel-button]:appearance-none"
          />
          {query ? (
            <button type="button" aria-label="Clear search" onClick={() => (setQuery(""), inputRef.current?.focus())} className="grid size-5 place-items-center rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring outline-none">
              <X size={12} weight="bold" />
            </button>
          ) : (
            <Shortcut keys="mod+F" size="sm" className="shrink-0 max-sm:hidden" />
          )}
        </label>
      </div>

      {/* Stats */}
      <dl className="grid grid-cols-3 gap-px border-b border-border bg-border @xl/trace:grid-cols-6">
        {stats.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-1 bg-card px-4 py-3 @xl/trace:px-3 @3xl/trace:px-4">
            <dt className="truncate text-xs text-muted-foreground">{label}</dt>
            <dd className={cn("text-lg leading-6 tabular-nums", label === "Errors" && value !== "0" && "text-destructive")}>{value}</dd>
          </div>
        ))}
      </dl>

      {/* Steps and timeline: one scroller, both axes. */}
      {model.visible.length === 0 ? (
        <div role="status" className="flex flex-col items-center gap-1 px-6 py-10 text-center">
          <Spinner size={18} className="mb-2 text-muted-foreground" label="Waiting" />
          <span className="font-medium">Waiting for the first step</span>
          <span className="text-muted-foreground">Spans appear here as the run starts them.</span>
        </div>
      ) : noMatch ? (
        <div role="status" className="flex flex-col items-center gap-1 px-6 py-10 text-center">
          <span className="mb-2 grid size-9 place-items-center rounded-lg border border-border bg-background text-muted-foreground">
            <Search size={16} />
          </span>
          <span className="font-medium">No matching steps</span>
          <span className="max-w-full truncate text-muted-foreground">Nothing in this trace matches “{query.trim()}”</span>
        </div>
      ) : (
        <div data-slot="trace-waterfall-scroll" className="max-h-[26rem] overflow-auto overscroll-contain">
          <div className="relative min-w-[36rem]">
            {/* Axis */}
            <div className="sticky top-0 z-40 flex h-9 items-center border-b border-border bg-card">
              <span className="flex w-60 shrink-0 items-center gap-1.5 ps-4 text-xs text-muted-foreground @3xl/trace:w-72">
                <TreeStructure size={14} />
                Steps
              </span>
              <span className="relative h-full flex-1 overflow-hidden border-s border-border">
                {model.ticks.map((t) => (
                  <span key={t} className="absolute top-1/2 -translate-y-1/2 ps-1.5 text-xs text-muted-foreground tabular-nums" style={{ left: `${pct(t)}%` }}>
                    {t >= 60 ? `${t / 60}m` : `${t}s`}
                  </span>
                ))}
                {model.live && <span aria-hidden className="absolute bottom-0.5 size-2 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card" style={{ left: `${pct(now)}%` }} />}
              </span>
            </div>

            <div className="relative" style={{ height: model.rows.length * ROW }}>
              {/* Grid lines, connectors and the now line sit over the timeline column. */}
              <div aria-hidden className="pointer-events-none absolute inset-y-0 start-60 end-0 overflow-hidden border-s border-border @3xl/trace:start-72">
                {model.ticks.slice(1).map((t) => (
                  <span key={t} className="absolute inset-y-0 w-px bg-border-faint" style={{ left: `${pct(t)}%` }} />
                ))}
                {model.rows.map((r, i) =>
                  r.parentRow === null ? null : (
                    <span
                      key={r.span.id}
                      className="absolute w-1.5 rounded-es-[5px] border-s border-b"
                      style={{
                        left: `calc(${pct(r.span.start)}% - 4px)`,
                        top: r.parentRow * ROW + ROW - 8,
                        height: (i - r.parentRow) * ROW - ROW / 2 + 8,
                        borderColor: COLOUR[r.span.kind],
                        opacity: 0.7,
                      }}
                    />
                  ),
                )}
                {model.live && <span className="absolute inset-y-0 z-30 w-px bg-foreground/70" style={{ left: `${pct(now)}%` }} />}
              </div>

              <ul>
                <AnimatePresence initial={false}>
                  {model.rows.map((r) => (
                    <motion.li
                      key={r.span.id}
                      layout={reduced ? false : "position"}
                      initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6, filter: "blur(2px)" }}
                      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: DUR.slow, ease: EASE }}
                    >
                      <TraceRow
                        row={r}
                        now={now}
                        pct={pct}
                        running={model.running(r.span)}
                        end={model.endOf(r.span)}
                        kids={model.kids.get(r.span.id) ?? []}
                        endOf={model.endOf}
                        cost={model.rollup(r.span)}
                        slowest={model.slowest?.id === r.span.id}
                        collapsed={collapsed.has(r.span.id)}
                        searching={query.trim() !== ""}
                        onToggle={() => toggle(r.span.id)}
                        open={openId === r.span.id}
                        onOpenChange={(o) => setOpenId(o ? r.span.id : null)}
                        parentName={r.span.parentId ? model.visible.find((s) => s.id === r.span.parentId)?.name : undefined}
                      />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Footer: legend and controls */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-4 py-2.5">
        <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
          {TRACE_KINDS.map((k) => (
            <li key={k.kind} className="flex items-center gap-1.5">
              <span aria-hidden className="h-2 w-3 rounded-[3px]" style={{ background: k.kind === "wait" ? hatch(k.colour) : solid(k.colour) }} />
              {k.label}
            </li>
          ))}
        </ul>
        {children && <div className="ms-auto flex items-center gap-2">{children}</div>}
      </div>
    </div>
  );
}

function TraceRow({
  row,
  now,
  pct,
  running,
  end,
  kids,
  endOf,
  cost,
  slowest,
  collapsed,
  searching,
  onToggle,
  open,
  onOpenChange,
  parentName,
}: {
  row: Row;
  now: number;
  pct: (t: number) => number;
  running: boolean;
  end: number;
  kids: TraceSpan[];
  endOf: (s: TraceSpan) => number;
  cost: number;
  slowest: boolean;
  collapsed: boolean;
  searching: boolean;
  onToggle: () => void;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  parentName?: string;
}) {
  const s = row.span;
  const colour = COLOUR[s.kind];
  const dur = end - s.start;
  const left = pct(s.start);
  const right = pct(end);
  const flip = right > 80;
  const label = running ? formatDuration(dur) : `${formatDuration(dur)}${cost > 0 ? ` · ${formatCost(cost)}` : ""}`;

  // An agent's bar: solid while it works itself, hatched while its children run.
  const segments: { from: number; to: number; wait: boolean }[] = [];
  if (row.hasKids) {
    const iv = kids
      .map((c) => [Math.max(s.start, c.start), Math.min(end, endOf(c))] as const)
      .filter(([a, b]) => b > a)
      .sort((a, b) => a[0] - b[0]);
    let cur = s.start;
    const merged: [number, number][] = [];
    for (const [a, b] of iv) {
      const last = merged[merged.length - 1];
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    for (const [a, b] of merged) {
      if (a > cur) segments.push({ from: cur, to: a, wait: false });
      segments.push({ from: a, to: b, wait: true });
      cur = Math.max(cur, b);
    }
    if (cur < end) segments.push({ from: cur, to: end, wait: false });
  } else segments.push({ from: s.start, to: end, wait: s.kind === "wait" });

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <div data-slot="trace-row" data-running={running || undefined} className={cn("group/row relative flex h-9 items-center hover:bg-foreground/[0.03]", open && "bg-foreground/[0.04]")}>
        {/* Step */}
        <div className="relative z-20 flex h-full w-60 shrink-0 items-center gap-1.5 pe-3 @3xl/trace:w-72" style={{ paddingInlineStart: 10 + row.depth * 14 }}>
          {/* Indent guides, one per ancestor level. */}
          {Array.from({ length: row.depth }, (_, d) => (
            <span key={d} aria-hidden className="absolute inset-y-0 w-px bg-border" style={{ insetInlineStart: 10 + d * 14 + 7 }} />
          ))}
          {row.hasKids && !searching ? (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={!collapsed}
              aria-label={`${collapsed ? "Expand" : "Collapse"} ${s.name}`}
              className="grid size-4 shrink-0 place-items-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronDown size={12} weight="bold" className={cn("transition-transform duration-200", collapsed && "-rotate-90")} />
            </button>
          ) : (
            <span className="size-4 shrink-0" />
          )}
          <span aria-hidden className="grid size-5.5 shrink-0 place-items-center rounded-[5px] border border-border bg-background text-muted-foreground [&_img]:size-3 [&_svg]:size-3">
            {s.icon ?? ICON[s.kind]}
          </span>
          <button
            type="button"
            onClick={() => onOpenChange(!open)}
            title={[s.name, s.model, s.meta].filter(Boolean).join(" · ")}
            className={cn("flex min-w-0 flex-1 items-center gap-1.5 rounded text-start outline-none focus-visible:ring-2 focus-visible:ring-ring", running && "text-muted-foreground")}
          >
            {running && <Spinner size={12} className="shrink-0" label={`${s.name} running`} />}
            <span className={cn("truncate", row.hasKids && "font-medium", s.kind === "error" && "text-destructive")}>{s.name}</span>
            {(s.model || s.meta) && <span className="hidden min-w-0 truncate text-muted-foreground @lg/trace:inline">{s.model ?? s.meta}</span>}
          </button>
        </div>

        {/* Timeline */}
        <div className="relative h-full flex-1 overflow-hidden">
          {segments.map((g, i) => (
            <span
              key={i}
              aria-hidden
              className={cn("absolute inset-y-2 rounded-[5px]", running && !g.wait && i === segments.length - 1 && "motion-safe:animate-pulse")}
              style={{
                left: `calc(${pct(g.from)}% + 1px)`,
                width: `max(3px, calc(${pct(g.to) - pct(g.from)}% - 2px))`,
                background: g.wait ? hatch(colour) : solid(colour),
              }}
            />
          ))}
          <PopoverPrimitive.Trigger asChild>
            <button
              type="button"
              data-sound="open"
              aria-label={`Details for ${s.name}`}
              className="absolute inset-y-1.5 z-10 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{ left: `${left}%`, width: `max(10px, ${right - left}%)` }}
            />
          </PopoverPrimitive.Trigger>
          <span
            className="pointer-events-none absolute top-1/2 z-10 flex -translate-y-1/2 items-center gap-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums"
            style={flip ? { right: `calc(${100 - left}% + 6px)` } : { left: `calc(${right}% + 6px)` }}
          >
            {flip && slowest && <Badge tone="amber" size="sm">Slowest</Badge>}
            {label}
            {!flip && slowest && <Badge tone="amber" size="sm">Slowest</Badge>}
          </span>
        </div>
      </div>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={12}
          data-slot="trace-waterfall-details"
          className="z-50 w-64 max-w-[calc(100vw-24px)] rounded-xl border border-border bg-popover p-3 text-sm text-popover-foreground shadow-flyout outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-safe:data-[state=open]:zoom-in-95"
        >
          <div className="flex items-center gap-2">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: s.kind === "wait" ? hatch(colour) : solid(colour) }} />
            <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
            <Badge size="sm" tone={running ? "warning" : s.kind === "error" ? "destructive" : "success"}>
              {running ? "Running" : s.kind === "error" ? "Failed" : "Done"}
            </Badge>
          </div>
          {(s.model || s.meta) && <p className="mt-1 truncate text-xs text-muted-foreground">{[s.model, s.meta].filter(Boolean).join(" · ")}</p>}
          <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            <dt className="text-muted-foreground">Kind</dt>
            <dd className="text-end">{TRACE_KINDS.find((k) => k.kind === s.kind)?.label}</dd>
            <dt className="text-muted-foreground">Started</dt>
            <dd className="text-end font-mono tabular-nums">{formatDuration(s.start)}</dd>
            <dt className="text-muted-foreground">Duration</dt>
            <dd className="text-end font-mono tabular-nums">{formatDuration(dur)}{running ? " so far" : ""}</dd>
            {cost > 0 && (
              <>
                <dt className="text-muted-foreground">Cost</dt>
                <dd className="text-end font-mono tabular-nums">{formatCost(cost)}</dd>
              </>
            )}
            {s.tokens !== undefined && !running && (
              <>
                <dt className="text-muted-foreground">Tokens</dt>
                <dd className="text-end font-mono tabular-nums">{s.tokens.toLocaleString()}</dd>
              </>
            )}
            {parentName && (
              <>
                <dt className="text-muted-foreground">Called by</dt>
                <dd className="truncate text-end">{parentName}</dd>
              </>
            )}
          </dl>
          {running && <p className="mt-2 text-xs text-tertiary">Still running at {formatDuration(now)}.</p>}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
