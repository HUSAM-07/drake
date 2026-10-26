// CRM Table (Kobra): accounts with owners, pipeline and win odds, in resizable columns. A card with
// its own scroll area and a sticky header; columns for selection, company, toned segment and stage
// tags (overflow in a "+2" popover), owner, open deals, pipeline value, win probability bars, an
// activity sparkline, last interaction and a row actions menu. Select-all is tri-state; columns
// resize by dragging their edge or with the arrow keys (double-click resets); `pinned` columns stay
// put while the rest scroll under them, with an edge shadow (`shadow`) once scrolled; the Segment &
// Stage header filters by tag, and the numeric headers (and Companies, Owner) sort. Empty and
// no-match states keep the header in place.
import { useEffect, useId, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { DropdownMenu as MenuPrimitive, Popover as PopoverPrimitive } from "radix-ui";
import {
  Activity,
  ArrowUp,
  Briefcase,
  Buildings,
  Check,
  CurrencyDollar,
  Funnel,
  History,
  Minus,
  MoreHorizontal,
  Search,
  Tag as TagIcon,
  Trophy,
  UserCircle,
  type IconComponent,
} from "@/components/icons-kobra";
import { cn, initials, useControllableState } from "./_shared";

/* --------------------------------------------------------------------------------- types */

export type TagTone = "gray" | "red" | "orange" | "amber" | "green" | "teal" | "blue" | "violet" | "pink";

export type CrmColumnId = "company" | "segment" | "owner" | "deals" | "value" | "probability" | "trend" | "lastInteraction";

export interface CrmRecord {
  id: string;
  company: string;
  /** Logo image; a monogram is drawn without one. */
  logo?: string;
  /** Segment and stage tags, toned through `tones`. */
  tags: string[];
  owner: { name: string; avatar?: string };
  openDeals: number;
  /** In dollars. */
  pipelineValue: number;
  /** 0–100. */
  winProbability: number;
  /** Recent activity counts, oldest first. */
  trend: number[];
  /** ISO date (YYYY-MM-DD) or a Date. */
  lastInteraction: string | Date;
}

export interface CrmTableProps extends Omit<ComponentProps<"div">, "children"> {
  records: CrmRecord[];
  /** Tag name → tone; unlisted tags are gray. */
  tones?: Record<string, TagTone>;
  selected?: Set<string>;
  onSelectedChange?: (ids: Set<string>) => void;
  /** Called from the row menu; `action` says which item was chosen. */
  onRecordAction?: (record: CrmRecord, action: CrmAction) => void;
  /** An edge shadow on the pinned columns once the table scrolls sideways. */
  shadow?: boolean;
  /** Columns that stay in place when scrolling sideways (moved to the front, in table order). */
  pinned?: CrmColumnId[];
}

export type CrmAction = "open" | "log" | "reassign" | "archive";

/* ------------------------------------------------------------------------------- columns */

interface ColumnDef {
  id: CrmColumnId;
  label: string;
  icon: IconComponent;
  width: number;
  min: number;
  max: number;
  align?: "end" | "center";
  sort?: (r: CrmRecord) => number | string;
}

const toTime = (d: string | Date) => (d instanceof Date ? d : new Date(d)).getTime();

const COLUMNS: ColumnDef[] = [
  { id: "company", label: "Companies", icon: Buildings, width: 184, min: 110, max: 420, sort: (r) => r.company.toLowerCase() },
  { id: "segment", label: "Segment & Stage", icon: TagIcon, width: 216, min: 130, max: 440 },
  { id: "owner", label: "Account Owner", icon: UserCircle, width: 172, min: 110, max: 360, sort: (r) => r.owner.name.toLowerCase() },
  { id: "deals", label: "Open Deals", icon: Briefcase, width: 128, min: 96, max: 240, align: "end", sort: (r) => r.openDeals },
  { id: "value", label: "Pipeline Value", icon: CurrencyDollar, width: 148, min: 112, max: 280, align: "end", sort: (r) => r.pipelineValue },
  { id: "probability", label: "Win Probability", icon: Trophy, width: 156, min: 124, max: 280, align: "end", sort: (r) => r.winProbability },
  { id: "trend", label: "Activity Trend", icon: Activity, width: 138, min: 104, max: 260, align: "center" },
  { id: "lastInteraction", label: "Last Interaction", icon: History, width: 150, min: 112, max: 280, sort: (r) => toTime(r.lastInteraction) },
];
const SELECT_W = 44;
const ACTIONS_W = 56;

const TONE: Record<TagTone, string | null> = {
  gray: null,
  red: "var(--destructive)",
  orange: "var(--chart-1)",
  amber: "var(--chart-5)",
  green: "var(--chart-2)",
  teal: "var(--chart-6)",
  blue: "var(--chart-3)",
  violet: "var(--chart-4)",
  pink: "var(--chart-7)",
};

const money = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeZone: "UTC" });

/* ------------------------------------------------------------------------------- bits */

export function CrmTag({ name, tone = "gray", className }: { name: string; tone?: TagTone; className?: string }) {
  const c = TONE[tone];
  const style: CSSProperties | undefined = c
    ? { color: c, background: `color-mix(in oklab, ${c} 12%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${c} 24%, transparent)` }
    : undefined;
  return (
    <span
      data-slot="crm-table-tag"
      data-tone={tone}
      style={style}
      className={cn("inline-flex h-[22px] shrink-0 items-center rounded-full px-2 text-[12.5px] leading-none whitespace-nowrap", !c && "bg-muted text-muted-foreground ring-1 ring-border ring-inset", className)}
    >
      {name}
    </span>
  );
}

function Avatar({ name, src, square = false }: { name: string; src?: string; square?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      data-slot="avatar"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-muted font-medium text-muted-foreground uppercase",
        "after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-border after:ring-inset",
        square ? "size-5 rounded-[5px] text-[11px]" : "size-6 rounded-full text-[10px]",
      )}
    >
      {src && !failed ? <img src={src} alt="" loading="lazy" className="size-full object-cover" onError={() => setFailed(true)} /> : square ? name.trim()[0] : initials(name)}
    </span>
  );
}

function Checkbox({ checked, onChange, label, className }: { checked: boolean | "mixed"; onChange: () => void; label: string; className?: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      data-slot="checkbox"
      data-sound={checked === true ? "toggleOff" : "toggleOn"}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
      className={cn(
        "relative grid size-4 shrink-0 place-items-center rounded-[4px] border border-strong bg-background text-primary-foreground outline-none transition-colors",
        "after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:ring-3 focus-visible:ring-ring/25",
        "aria-checked:border-primary aria-checked:bg-primary aria-[checked=mixed]:border-primary aria-[checked=mixed]:bg-primary",
        className,
      )}
    >
      {checked === "mixed" ? <Minus weight="bold" className="size-3" /> : checked ? <Check weight="bold" className="size-3" /> : null}
    </button>
  );
}

function WinBars({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const filled = Math.max(v > 0 ? 1 : 0, Math.round(v / 20));
  const tone = v >= 60 ? "bg-success" : v >= 35 ? "bg-warning" : "bg-destructive";
  return (
    <span className="ms-auto flex w-fit items-center gap-2.5">
      <span className="tabular-nums">
        {v}
        <span className="text-muted-foreground">%</span>
      </span>
      <span aria-hidden="true" className="flex items-center gap-[3px]">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className={cn("h-4 w-1.5 shrink-0 rounded-full", i < filled ? tone : "bg-foreground/10")} />
        ))}
      </span>
    </span>
  );
}

function Sparkline({ values, label }: { values: number[]; label: string }) {
  const raw = useId();
  const id = `spark-${raw.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const W = 72;
  const H = 20;
  if (values.length < 2) return <span className="text-tertiary">—</span>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * W, H - 2 - ((v - min) / span) * (H - 4)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const rising = values[values.length - 1]! >= values[0]!;
  const color = rising ? "var(--chart-2)" : "var(--chart-7)";
  return (
    <svg role="img" aria-label={`${label} activity, ${rising ? "rising" : "falling"}`} viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="pointer-events-none mx-auto block overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.3 }} />
          <stop offset="100%" style={{ stopColor: color, stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <path d={`${line}L${W},${H}L0,${H}Z`} style={{ fill: `url(#${id})` }} />
      <path d={line} fill="none" style={{ stroke: color }} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function ResizeHandle({ label, value, min, max, onChange, onReset }: { label: string; value: number; min: number; max: number; onChange: (w: number) => void; onReset: () => void }) {
  const start = useRef<{ x: number; w: number; dir: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const clamp = (w: number) => Math.round(Math.max(min, Math.min(max, w)));
  const end = () => {
    start.current = null;
    setDragging(false);
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize the ${label} column`}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      data-dragging={dragging || undefined}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
        start.current = { x: e.clientX, w: value, dir: rtl ? -1 : 1 };
        setDragging(true);
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (s) onChange(clamp(s.w + (e.clientX - s.x) * s.dir));
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={onReset}
      onKeyDown={(e: KeyboardEvent) => {
        const step = e.shiftKey ? 40 : 10;
        const next = { ArrowLeft: value - step, ArrowRight: value + step, Home: min, End: max }[e.key];
        if (next !== undefined) {
          e.preventDefault();
          onChange(clamp(next));
        } else if (e.key === "Enter") {
          e.preventDefault();
          onReset();
        }
      }}
      className="group/handle absolute inset-y-0 end-0 z-10 w-2.5 cursor-col-resize touch-none outline-none pointer-coarse:w-4"
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-y-2 end-0 w-[3px] rounded-full bg-muted-foreground/50 opacity-0 transition-[opacity,background-color] duration-150",
          "group-hover/handle:opacity-100 group-focus-visible/handle:bg-ring group-focus-visible/handle:opacity-100 group-data-[dragging]/handle:bg-foreground group-data-[dragging]/handle:opacity-100",
        )}
      />
    </div>
  );
}

const popoverCls = "z-50 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-flyout outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none";

function TagsCell({ tags, tones, company }: { tags: string[]; tones: Record<string, TagTone>; company: string }) {
  const shown = tags.slice(0, 2);
  const rest = tags.length - shown.length;
  const ref = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setClipped(el.scrollWidth > el.clientWidth + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, [tags.length]);
  if (!tags.length) return <span className="text-tertiary">—</span>;
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span ref={ref} className="flex min-w-0 gap-1 overflow-hidden" style={clipped ? { maskImage: "linear-gradient(to right, black calc(100% - 1rem), transparent)" } : undefined}>
        {shown.map((t) => (
          <CrmTag key={t} name={t} tone={tones[t]} />
        ))}
      </span>
      {rest > 0 ? (
        <PopoverPrimitive.Root>
          <PopoverPrimitive.Trigger
            data-sound="open"
            aria-label={`${rest} more tags for ${company}`}
            className="inline-flex h-[22px] shrink-0 items-center rounded-full px-1.5 text-[12.5px] text-muted-foreground tabular-nums ring-1 ring-border ring-inset outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 data-[state=open]:bg-muted"
          >
            +{rest}
          </PopoverPrimitive.Trigger>
          <PopoverPrimitive.Portal>
            <PopoverPrimitive.Content side="bottom" align="start" sideOffset={6} collisionPadding={8} className={cn(popoverCls, "w-max max-w-64 p-2")}>
              <p className="mb-1.5 px-0.5 text-xs text-muted-foreground">{company}</p>
              <div className="flex flex-wrap gap-1">
                {tags.map((t) => (
                  <CrmTag key={t} name={t} tone={tones[t]} />
                ))}
              </div>
            </PopoverPrimitive.Content>
          </PopoverPrimitive.Portal>
        </PopoverPrimitive.Root>
      ) : null}
    </span>
  );
}

function TagFilter({ all, value, onChange, tones }: { all: string[]; value: Set<string>; onChange: (v: Set<string>) => void; tones: Record<string, TagTone> }) {
  const flip = (t: string) => {
    const next = new Set(value);
    if (next.has(t)) next.delete(t);
    else next.add(t);
    onChange(next);
  };
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger
        data-sound="open"
        aria-label={value.size ? `Filter by tag, ${value.size} selected` : "Filter by tag"}
        className={cn(
          "relative ms-auto grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 data-[state=open]:bg-muted data-[state=open]:text-foreground",
          value.size > 0 && "text-foreground",
        )}
      >
        <Funnel weight={value.size ? "fill" : "regular"} className="size-3.5" />
        {value.size > 0 ? (
          <span aria-hidden="true" className="absolute -end-1 -top-1 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-primary px-1 text-[9px] leading-none font-medium text-primary-foreground tabular-nums">
            {value.size}
          </span>
        ) : null}
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content side="bottom" align="start" sideOffset={6} collisionPadding={8} className={cn(popoverCls, "w-56")}>
          <div className="flex items-center justify-between px-2 pt-1 pb-1.5">
            <span className="text-xs font-medium text-muted-foreground">Show tags</span>
            <button type="button" data-sound="tap" disabled={!value.size} onClick={() => onChange(new Set())} className="rounded px-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-40">
              Clear
            </button>
          </div>
          <div role="group" aria-label="Tags" className="max-h-64 overflow-y-auto">
            {all.map((t) => {
              const on = value.has(t);
              return (
                <button
                  key={t}
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={on}
                  data-sound="select"
                  onClick={() => flip(t)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start outline-none hover:bg-muted focus-visible:bg-muted"
                >
                  <span aria-hidden="true" className={cn("grid size-4 shrink-0 place-items-center rounded-[4px] border text-primary-foreground", on ? "border-primary bg-primary" : "border-strong")}>
                    {on ? <Check weight="bold" className="size-3" /> : null}
                  </span>
                  <CrmTag name={t} tone={tones[t]} />
                </button>
              );
            })}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

function RowMenu({ record, onAction }: { record: CrmRecord; onAction?: (r: CrmRecord, a: CrmAction) => void }) {
  const item = "flex cursor-default items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] outline-none select-none data-[highlighted]:bg-muted";
  return (
    <MenuPrimitive.Root>
      <MenuPrimitive.Trigger
        data-sound="open"
        aria-label={`Actions for ${record.company}`}
        className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 data-[state=open]:bg-muted data-[state=open]:text-foreground"
      >
        <MoreHorizontal weight="bold" className="size-4" />
      </MenuPrimitive.Trigger>
      <MenuPrimitive.Portal>
        <MenuPrimitive.Content align="end" sideOffset={4} collisionPadding={8} className={cn(popoverCls, "min-w-44")}>
          <MenuPrimitive.Item data-sound="select" className={item} onSelect={() => onAction?.(record, "open")}>
            Open account
          </MenuPrimitive.Item>
          <MenuPrimitive.Item data-sound="select" className={item} onSelect={() => onAction?.(record, "log")}>
            Log activity
          </MenuPrimitive.Item>
          <MenuPrimitive.Item data-sound="select" className={item} onSelect={() => onAction?.(record, "reassign")}>
            Reassign owner
          </MenuPrimitive.Item>
          <MenuPrimitive.Separator className="my-1 h-px bg-border" />
          <MenuPrimitive.Item data-sound="destructive" className={cn(item, "text-destructive data-[highlighted]:bg-destructive-subtle")} onSelect={() => onAction?.(record, "archive")}>
            Archive
          </MenuPrimitive.Item>
        </MenuPrimitive.Content>
      </MenuPrimitive.Portal>
    </MenuPrimitive.Root>
  );
}

/* ---------------------------------------------------------------------------------- table */

type Sort = { id: CrmColumnId; dir: "asc" | "desc" } | null;

export function CrmTable({ records, tones = {}, selected, onSelectedChange, onRecordAction, shadow = true, pinned = ["company"], className, ...props }: CrmTableProps) {
  const [sel, setSel] = useControllableState<Set<string>>({ value: selected, defaultValue: new Set(), onChange: onSelectedChange });
  const [widths, setWidths] = useState<Record<string, number>>(() => Object.fromEntries(COLUMNS.map((c) => [c.id, c.width])));
  const [sort, setSort] = useState<Sort>(null);
  const [filter, setFilter] = useState<Set<string>>(() => new Set());
  const [scrolled, setScrolled] = useState(false);
  const [viewW, setViewW] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    setViewW(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pinSet = new Set(pinned);
  const cols = [...COLUMNS.filter((c) => pinSet.has(c.id)), ...COLUMNS.filter((c) => !pinSet.has(c.id))];
  const pinnedCols = cols.filter((c) => pinSet.has(c.id));
  const offsets: Record<string, number> = {};
  let x = SELECT_W;
  for (const c of pinnedCols) {
    offsets[c.id] = x;
    x += widths[c.id]!;
  }
  const lastPinned = pinnedCols.length ? pinnedCols[pinnedCols.length - 1]!.id : "select";
  const tableW = SELECT_W + ACTIONS_W + cols.reduce((s, c) => s + widths[c.id]!, 0);
  const colCount = cols.length + 2;

  const allTags = useMemo(() => [...new Set(records.flatMap((r) => r.tags))].sort((a, b) => a.localeCompare(b)), [records]);
  const rows = useMemo(() => {
    let out = filter.size ? records.filter((r) => r.tags.some((t) => filter.has(t))) : records;
    if (sort) {
      const def = COLUMNS.find((c) => c.id === sort.id)?.sort;
      if (def) {
        const k = sort.dir === "asc" ? 1 : -1;
        out = [...out].sort((a, b) => {
          const va = def(a);
          const vb = def(b);
          return (typeof va === "string" ? va.localeCompare(String(vb)) : va - (vb as number)) * k;
        });
      }
    }
    return out;
  }, [records, filter, sort]);

  const allSelected = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const someSelected = rows.some((r) => sel.has(r.id));
  const toggleAll = () => {
    const next = new Set(sel);
    if (allSelected) rows.forEach((r) => next.delete(r.id));
    else rows.forEach((r) => next.add(r.id));
    setSel(next);
  };
  const toggleOne = (id: string) => {
    const next = new Set(sel);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSel(next);
  };
  const cycleSort = (id: CrmColumnId) =>
    setSort((s) => (!s || s.id !== id ? { id, dir: id === "company" || id === "owner" ? "asc" : "desc" } : s.dir === (id === "company" || id === "owner" ? "asc" : "desc") ? { id, dir: s.dir === "asc" ? "desc" : "asc" } : null));

  const shadowCls =
    "after:pointer-events-none after:absolute after:inset-y-0 after:start-full after:-ms-px after:w-4 after:bg-linear-to-r after:from-overlay/40 after:to-transparent after:opacity-0 after:transition-opacity after:duration-200 group-data-[scrolled]/crm:after:opacity-100 motion-reduce:after:transition-none rtl:after:bg-linear-to-l";
  const stick = (id: CrmColumnId | "select"): { className: string; style?: CSSProperties } => {
    if (id === "select") return { className: cn("sticky start-0", lastPinned === "select" && shadow && shadowCls) };
    if (!pinSet.has(id)) return { className: "" };
    return { className: cn("sticky", lastPinned === id && shadow && shadowCls), style: { insetInlineStart: offsets[id] } };
  };

  const th = "h-10 border-e border-b border-border bg-card px-3 text-start text-[13px] font-normal whitespace-nowrap text-muted-foreground";
  const td = cn(
    "h-10 border-e border-b border-border bg-card px-3 align-middle whitespace-nowrap",
    "group-hover/row:bg-linear-to-r group-hover/row:from-foreground/[0.035] group-hover/row:to-foreground/[0.035]",
    "group-data-[selected]/row:bg-linear-to-r group-data-[selected]/row:from-primary/[0.07] group-data-[selected]/row:to-primary/[0.07]",
  );

  const empty = records.length === 0;
  const noMatch = !empty && rows.length === 0;

  const cell = (c: ColumnDef, r: CrmRecord): ReactNode => {
    switch (c.id) {
      case "company":
        return (
          <span className="flex min-w-0 items-center gap-2">
            <Avatar name={r.company} src={r.logo} square />
            <span className="truncate font-medium text-foreground" title={r.company}>
              {r.company}
            </span>
          </span>
        );
      case "segment":
        return <TagsCell tags={r.tags} tones={tones} company={r.company} />;
      case "owner":
        return (
          <span className="flex min-w-0 items-center gap-2">
            <Avatar name={r.owner.name} src={r.owner.avatar} />
            <span className="truncate" title={r.owner.name}>
              {r.owner.name}
            </span>
          </span>
        );
      case "deals":
        return <span className="tabular-nums">{r.openDeals}</span>;
      case "value":
        return (
          <span className="block truncate font-mono text-[13px] tabular-nums">
            <span className="text-muted-foreground">$</span> {money.format(r.pipelineValue)}
          </span>
        );
      case "probability":
        return <WinBars value={r.winProbability} />;
      case "trend":
        return <Sparkline values={r.trend} label={r.company} />;
      case "lastInteraction": {
        const d = r.lastInteraction instanceof Date ? r.lastInteraction : new Date(r.lastInteraction);
        const ok = !Number.isNaN(d.getTime());
        return (
          <span className="flex min-w-0 items-center gap-2">
            <History className="size-4 shrink-0 text-muted-foreground" />
            {ok ? (
              <time dateTime={d.toISOString().slice(0, 10)} title={fullDate.format(d)} className="truncate">
                {shortDate.format(d)}
              </time>
            ) : (
              <span className="text-tertiary">Never</span>
            )}
          </span>
        );
      }
    }
  };

  return (
    <div
      data-slot="crm-table"
      data-scrolled={(scrolled && shadow) || undefined}
      className={cn("group/crm relative flex max-h-[30rem] w-full max-w-full flex-col overflow-hidden rounded-xl border border-border bg-card text-sm text-foreground", className)}
      {...props}
    >
      <div
        ref={scroller}
        data-slot="crm-table-scroller"
        onScroll={(e) => setScrolled(Math.abs(e.currentTarget.scrollLeft) > 0)}
        className="min-h-0 flex-1 overflow-auto overscroll-contain"
      >
        <table className="table-fixed border-separate border-spacing-0" style={{ width: tableW, minWidth: tableW }}>
          <colgroup>
            <col style={{ width: SELECT_W }} />
            {cols.map((c) => (
              <col key={c.id} style={{ width: widths[c.id] }} />
            ))}
            <col style={{ width: ACTIONS_W }} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className={cn(th, "top-0 z-30 px-0", stick("select").className)} style={{ position: "sticky" }}>
                <span className="grid place-items-center">
                  <Checkbox checked={allSelected ? true : someSelected ? "mixed" : false} onChange={toggleAll} label="Select all companies" className={cn(!rows.length && "pointer-events-none opacity-40")} />
                </span>
              </th>
              {cols.map((c) => {
                const s = stick(c.id);
                const sorted = sort?.id === c.id ? sort.dir : null;
                const Icon = c.icon;
                const iconSlot = (
                  <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center">
                    <Icon className={cn("col-start-1 row-start-1 size-4 transition-[opacity,scale] duration-200 motion-reduce:transition-none", sorted && "scale-50 opacity-0")} />
                    <ArrowUp
                      weight="bold"
                      className={cn(
                        "col-start-1 row-start-1 size-3.5 text-foreground transition-[opacity,scale,rotate] duration-200 motion-reduce:transition-none",
                        sorted ? "scale-100 opacity-100" : "scale-50 opacity-0",
                        sorted === "desc" && "rotate-180",
                      )}
                    />
                  </span>
                );
                return (
                  <th
                    key={c.id}
                    scope="col"
                    aria-sort={sorted ? (sorted === "asc" ? "ascending" : "descending") : undefined}
                    className={cn(th, "top-0", pinSet.has(c.id) ? "z-30" : "z-20", s.className)}
                    style={{ position: "sticky", ...s.style }}
                  >
                    <span className="flex min-w-0 items-center gap-1">
                      {c.sort ? (
                        <button
                          type="button"
                          data-sound="select"
                          onClick={() => cycleSort(c.id)}
                          className={cn(
                            "-mx-1.5 flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40",
                            c.align === "end" && "flex-row-reverse text-end",
                            sorted && "text-foreground",
                          )}
                        >
                          {iconSlot}
                          <span className="truncate">{c.label}</span>
                        </button>
                      ) : (
                        <span className={cn("flex h-7 min-w-0 flex-1 items-center gap-1.5", c.align === "center" && "justify-center")}>
                          {iconSlot}
                          <span className="truncate">{c.label}</span>
                        </span>
                      )}
                      {c.id === "segment" && allTags.length ? <TagFilter all={allTags} value={filter} onChange={setFilter} tones={tones} /> : null}
                    </span>
                    <ResizeHandle
                      label={c.label}
                      value={widths[c.id]!}
                      min={c.min}
                      max={c.max}
                      onChange={(w) => setWidths((p) => ({ ...p, [c.id]: w }))}
                      onReset={() => setWidths((p) => ({ ...p, [c.id]: c.width }))}
                    />
                  </th>
                );
              })}
              <th scope="col" className={cn(th, "sticky top-0 z-20 border-e-0 px-0")}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const on = sel.has(r.id);
              return (
                <tr key={r.id} data-slot="crm-table-row" data-id={r.id} data-selected={on || undefined} className="group/row">
                  <td className={cn(td, "z-10 px-0", stick("select").className)}>
                    <span className="grid place-items-center">
                      <Checkbox checked={on} onChange={() => toggleOne(r.id)} label={`Select ${r.company}`} />
                    </span>
                  </td>
                  {cols.map((c) => {
                    const s = stick(c.id);
                    return (
                      <td key={c.id} className={cn(td, s.className, pinSet.has(c.id) && "z-10", c.align === "end" && "text-end", c.align === "center" && "text-center")} style={s.style}>
                        <div className="min-w-0">{cell(c, r)}</div>
                      </td>
                    );
                  })}
                  <td className={cn(td, "border-e-0 px-0 text-center")}>
                    <RowMenu record={r} onAction={onRecordAction} />
                  </td>
                </tr>
              );
            })}
            {empty || noMatch ? (
              <tr>
                <td colSpan={colCount} className="border-0 p-0">
                  <div className="sticky start-0 flex flex-col items-center justify-center gap-2 px-6 py-14 text-center" style={{ width: viewW || "100%" }}>
                    <span className="grid size-10 place-items-center rounded-xl bg-muted text-muted-foreground">{empty ? <Buildings className="size-5" /> : <Search className="size-5" />}</span>
                    <p className="font-medium">{empty ? "No companies yet" : "No companies match"}</p>
                    <p className="max-w-xs text-[13px] text-muted-foreground">
                      {empty ? "Accounts you add or import will show up here with their owners and pipeline." : "None of the accounts carry the tags you picked."}
                    </p>
                    {noMatch ? (
                      <button type="button" data-sound="tap" onClick={() => setFilter(new Set())} className="mt-1 h-8 rounded-full bg-secondary px-3 text-[13px] font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/25">
                        Clear filter
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
