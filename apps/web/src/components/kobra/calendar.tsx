// Calendar (Kobra): a date grid for picking one day, several days or a range. Our own grid, no
// react-day-picker: months come from Intl, so any calendar system the browser knows works
// (gregory, islamic-umalqura, islamic-civil, persian, buddhist, roc, japanese…): month
// boundaries are found by asking Intl.DateTimeFormat which day of the month each date is, and
// days, weekdays, months and years are labelled in the chosen locale and numerals. RTL for
// right-to-left locales, week start from the locale's week info. Covers mode single / multiple /
// range, layout default / compact, captionLayout label / dropdown / dropdown-months /
// dropdown-years, disabled (all, "future", "past" or a matcher), numberOfMonths, period quick
// picks (Day / Month / Quarter / Year), today marked, range hover preview and a full keyboard
// grid (arrows, PageUp/Down, Shift+PageUp/Down, Home/End, Enter/Space).
import { useEffect, useId, useMemo, useRef, useState, type ButtonHTMLAttributes, type HTMLAttributes, type KeyboardEvent } from "react";
import { motion } from "motion/react";
import { ChevronDown, ChevronRight } from "@/components/icons-kobra";
import { cn, DUR, EASE, morphSpring, useControllableState, useReducedMotion } from "./_shared";

/* ------------------------------------------------------------------ types */

export type CalendarMode = "single" | "multiple" | "range";
export type CalendarLayout = "default" | "compact";
export type CalendarCaptionLayout = "label" | "dropdown" | "dropdown-months" | "dropdown-years";
export type CalendarPeriod = "day" | "month" | "quarter" | "year";
export interface DateRange {
  from?: Date;
  to?: Date;
}
/** single → Date | null, multiple → Date[], range → DateRange. */
export type CalendarValue = Date | null | Date[] | DateRange;
export type CalendarDisabled = boolean | "future" | "past" | ((date: Date) => boolean);

/* ------------------------------------------------------------- day maths */
// Days are integers (days since 1970-01-01) so DST and time zones never shift a cell; they're
// formatted as UTC midnights.

const DAY_MS = 86_400_000;
const toNum = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
const fromNum = (n: number) => {
  const u = new Date(n * DAY_MS);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
};
const utc = (n: number) => new Date(n * DAY_MS);
/** 0 = Sunday … 6 = Saturday (1970-01-01 was a Thursday). */
const weekdayOf = (n: number) => (((n + 4) % 7) + 7) % 7;
const todayNum = () => toNum(new Date());

const ymdCache = new Map<string, { y: string; m: number; d: number }>();
const ymdFmt = new Map<string, Intl.DateTimeFormat>();
/** Year key, month number and day of month of a day in a calendar system. */
function ymd(cal: string, n: number) {
  const key = `${cal}:${n}`;
  const hit = ymdCache.get(key);
  if (hit) return hit;
  let f = ymdFmt.get(cal);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { calendar: cal, numberingSystem: "latn", timeZone: "UTC", era: "short", year: "numeric", month: "numeric", day: "numeric" });
    ymdFmt.set(cal, f);
  }
  let y = "";
  let m = 1;
  let d = 1;
  for (const p of f.formatToParts(utc(n))) {
    if (p.type === "era" || p.type === "year" || (p.type as string) === "relatedYear") y += p.value;
    else if (p.type === "month") m = parseInt(p.value, 10) || 1;
    else if (p.type === "day") d = parseInt(p.value, 10) || 1;
  }
  if (ymdCache.size > 20_000) ymdCache.clear();
  const out = { y, m, d };
  ymdCache.set(key, out);
  return out;
}

const monthStart = (cal: string, n: number) => n - (ymd(cal, n).d - 1);
function monthLength(cal: string, start: number) {
  for (let k = 28; k <= 32; k++) if (ymd(cal, start + k).d === 1) return k;
  return 30;
}
function addMonths(cal: string, start: number, k: number) {
  let s = monthStart(cal, start);
  for (let i = 0; i < k; i++) s += monthLength(cal, s);
  for (let i = 0; i > k; i--) s = monthStart(cal, s - 1);
  return s;
}
/** The same month k years on (12-month calendars), without walking every month. */
function shiftYears(cal: string, start: number, k: number) {
  if (k === 0) return start;
  const yearLen = cal.startsWith("islamic") ? 354.367 : 365.2425;
  const want = ymd(cal, start).m;
  let s = monthStart(cal, start + 14 + Math.round(k * yearLen));
  const got = ymd(cal, s).m;
  const delta = ((want - got + 18) % 12) - 6;
  if (delta) s = addMonths(cal, s, delta);
  return s;
}
const yearStart = (cal: string, start: number) => addMonths(cal, start, -(ymd(cal, start).m - 1));
function periodRange(cal: string, day: number, period: CalendarPeriod): [number, number] {
  if (period === "day") return [day, day];
  const ms = monthStart(cal, day);
  if (period === "month") return [ms, ms + monthLength(cal, ms) - 1];
  if (period === "quarter") {
    const qs = addMonths(cal, ms, -((ymd(cal, ms).m - 1) % 3));
    return [qs, addMonths(cal, qs, 3) - 1];
  }
  const ys = yearStart(cal, ms);
  return [ys, shiftYears(cal, ys, 1) - 1];
}

/* --------------------------------------------------------------- locale */

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function dtf(locale: string, cal: string, nu: string | undefined, opts: Intl.DateTimeFormatOptions) {
  const key = `${locale}|${cal}|${nu}|${JSON.stringify(opts)}`;
  let f = fmtCache.get(key);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat(locale, { calendar: cal, numberingSystem: nu, timeZone: "UTC", ...opts });
    } catch {
      f = new Intl.DateTimeFormat(undefined, { timeZone: "UTC", ...opts });
    }
    fmtCache.set(key, f);
  }
  return f;
}

type WeekInfoLocale = Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number }; getTextInfo?: () => { direction: string }; textInfo?: { direction: string } };

/** First day of the week, 0 = Sunday, from the locale's week info. */
function localeWeekStart(locale: string): number {
  try {
    const l = new Intl.Locale(locale) as WeekInfoLocale;
    const info = l.getWeekInfo?.() ?? l.weekInfo;
    if (info?.firstDay) return info.firstDay % 7;
  } catch {
    /* fall through */
  }
  const lang = locale.toLowerCase();
  if (lang === "en-us" || lang === "en" || /^(ja|zh|th|he)/.test(lang)) return 0;
  if (/^(ar|fa)/.test(lang)) return 6;
  return 1;
}

function localeDir(locale: string): "rtl" | "ltr" {
  try {
    const l = new Intl.Locale(locale) as WeekInfoLocale;
    const dir = l.getTextInfo?.().direction ?? l.textInfo?.direction;
    if (dir) return dir === "rtl" ? "rtl" : "ltr";
  } catch {
    /* fall through */
  }
  return /^(ar|fa|he|ur|ps|yi)\b/i.test(locale) ? "rtl" : "ltr";
}

function periodLabel(locale: string, p: CalendarPeriod) {
  const fallback = { day: "Day", month: "Month", quarter: "Quarter", year: "Year" }[p];
  try {
    const s = new Intl.DisplayNames(locale, { type: "dateTimeField" }).of(p);
    return s ? s.charAt(0).toLocaleUpperCase(locale) + s.slice(1) : fallback;
  } catch {
    return fallback;
  }
}

/* ------------------------------------------------------------ selection */

type Sel = { kind: "set"; days: number[] } | { kind: "range"; from?: number; to?: number };

function normalize(mode: CalendarMode, v: CalendarValue | undefined): Sel {
  const isRange = (x: unknown): x is DateRange => !!x && typeof x === "object" && !(x instanceof Date) && !Array.isArray(x);
  if (mode === "range") {
    if (isRange(v)) return { kind: "range", from: v.from ? toNum(v.from) : undefined, to: v.to ? toNum(v.to) : undefined };
    if (v instanceof Date) return { kind: "range", from: toNum(v) };
    if (Array.isArray(v) && v.length) {
      const ns = v.map(toNum).sort((a, b) => a - b);
      return { kind: "range", from: ns[0], to: ns[ns.length - 1] };
    }
    return { kind: "range" };
  }
  let days: number[] = [];
  if (v instanceof Date) days = [toNum(v)];
  else if (Array.isArray(v)) days = v.map(toNum);
  else if (isRange(v)) days = [v.from, v.to].filter((d): d is Date => !!d).map(toNum);
  return { kind: "set", days: mode === "single" ? days.slice(0, 1) : days };
}

const emptyFor = (mode: CalendarMode): CalendarValue => (mode === "single" ? null : mode === "multiple" ? [] : {});

/* --------------------------------------------------------------- styles */

const SIZES = {
  default: { cell: "size-9 text-sm", weekday: "h-8 text-[13px]", gap: "gap-6", pad: "p-3", caption: "h-9" },
  compact: { cell: "size-8 text-[13px]", weekday: "h-7 text-xs", gap: "gap-4", pad: "p-2", caption: "h-8" },
} as const;

/* ------------------------------------------------------------ day button */

export interface CalendarDayButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  day: Date;
  selected?: boolean;
  rangeMiddle?: boolean;
  today?: boolean;
  previewEnd?: boolean;
  layout?: CalendarLayout;
}

/** One day: the pressable face inside a grid cell. Calendar renders these; exported for reuse. */
export function CalendarDayButton({ day, selected, rangeMiddle, today, previewEnd, layout = "default", className, children, ...props }: CalendarDayButtonProps) {
  const off = props["aria-disabled"] === true || props.disabled;
  return (
    <button
      type="button"
      data-slot="calendar-day-button"
      data-selected={selected || undefined}
      data-today={today || undefined}
      data-sound="select"
      aria-current={today ? "date" : undefined}
      className={cn(
        "relative z-[1] inline-flex items-center justify-center rounded-md tabular-nums outline-none select-none",
        "transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
        "focus-visible:ring-3 focus-visible:ring-ring/25",
        SIZES[layout].cell,
        selected ? "bg-primary font-medium text-primary-foreground hover:bg-primary-hover" : rangeMiddle ? "text-foreground hover:bg-accent" : "text-foreground hover:bg-accent",
        today && !selected && "font-semibold",
        previewEnd && !selected && "ring-1 ring-strong ring-inset",
        off && "cursor-not-allowed text-tertiary line-through decoration-strong hover:bg-transparent",
        className,
      )}
      {...props}
    >
      {children}
      {today && <span aria-hidden className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current" />}
    </button>
  );
}

/* -------------------------------------------------------------- calendar */

export interface CalendarProps extends Omit<HTMLAttributes<HTMLDivElement>, "defaultValue" | "onChange" | "dir"> {
  mode?: CalendarMode;
  value?: CalendarValue;
  defaultValue?: CalendarValue;
  onValueChange?: (value: CalendarValue) => void;
  layout?: CalendarLayout;
  captionLayout?: CalendarCaptionLayout;
  /** true disables the whole calendar; "future" / "past" disable days after / before today. */
  disabled?: CalendarDisabled;
  numberOfMonths?: number;
  /** Day / Month / Quarter / Year quick picks above the grid. */
  periods?: boolean;
  /** BCP 47 tag: "en-US", "ar", "fa", "th", "zh-TW", "ja"… */
  locale?: string;
  /** Intl calendar id: "gregory", "islamic-umalqura", "islamic-civil", "persian", "buddhist", "roc", "japanese"… */
  calendar?: string;
  /** Numbering system ("latn", "arab", "arabext", "thai", "hanidec"…); the locale's own by default. */
  numerals?: string;
  /** Override the locale's first day of the week (0 = Sunday). */
  weekStartsOn?: number;
  /** The month shown first; defaults to the selection, else today. */
  defaultMonth?: Date;
  dir?: "ltr" | "rtl";
}

export function Calendar({
  mode = "range",
  value,
  defaultValue,
  onValueChange,
  layout = "default",
  captionLayout = "label",
  disabled = false,
  numberOfMonths = 2,
  periods = true,
  locale = "en-US",
  calendar: cal = "gregory",
  numerals,
  weekStartsOn,
  defaultMonth,
  dir: dirProp,
  className,
  ...props
}: CalendarProps) {
  const reduced = useReducedMotion();
  const uid = useId();
  const sz = SIZES[layout];
  const nu = numerals || undefined;
  const dir = dirProp ?? localeDir(locale);
  const rtl = dir === "rtl";
  const weekStart = weekStartsOn ?? localeWeekStart(locale);
  const today = todayNum();
  const allOff = disabled === true;
  const count = Math.max(1, Math.floor(numberOfMonths));

  const [raw, setRaw] = useControllableState<CalendarValue>({ value, defaultValue: defaultValue ?? emptyFor(mode), onChange: onValueChange });
  const sel = useMemo(() => normalize(mode, raw), [mode, raw]);
  const selStart = sel.kind === "range" ? sel.from : sel.days.length ? Math.min(...sel.days) : undefined;

  // `view` is any day in the first visible month, so switching calendar systems keeps the place.
  const [view, setView] = useState(() => (defaultMonth ? toNum(defaultMonth) : (selStart ?? today)));
  const first = useMemo(() => monthStart(cal, view), [cal, view]);
  const months = useMemo(() => {
    const out = [first];
    for (let i = 1; i < count; i++) out.push(out[i - 1]! + monthLength(cal, out[i - 1]!));
    return out;
  }, [cal, first, count]);
  const last = months[months.length - 1]!;
  const end = last + monthLength(cal, last); // exclusive

  const [focusDay, setFocusDay] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [period, setPeriod] = useState<CalendarPeriod | null>(null);
  const dirRef = useRef(0);
  const kbRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);

  const isOff = (n: number) => {
    if (allOff) return true;
    if (disabled === "future") return n > today;
    if (disabled === "past") return n < today;
    if (typeof disabled === "function") return disabled(fromNum(n));
    return false;
  };

  const visible = (n: number | null | undefined): n is number => n != null && n >= first && n < end;
  const tabDay = visible(focusDay)
    ? focusDay
    : visible(selStart)
      ? selStart
      : visible(today)
        ? today
        : first;

  const goTo = (n: number, d = 0) => {
    dirRef.current = d;
    setView(n);
  };

  // Keyboard moves focus by state; this puts the DOM focus on the new day once it renders.
  useEffect(() => {
    if (!kbRef.current || focusDay == null) return;
    kbRef.current = false;
    rootRef.current?.querySelector<HTMLButtonElement>(`[data-day="${focusDay}"]`)?.focus();
  }, [focusDay, first]);

  const emit = (next: Sel) => {
    if (next.kind === "range") setRaw({ from: next.from != null ? fromNum(next.from) : undefined, to: next.to != null ? fromNum(next.to) : undefined });
    else if (mode === "single") setRaw(next.days.length ? fromNum(next.days[0]!) : null);
    else setRaw([...next.days].sort((a, b) => a - b).map(fromNum));
  };

  const pick = (n: number) => {
    if (allOff || isOff(n)) return;
    setPeriod(null);
    if (mode === "single") return emit({ kind: "set", days: [n] });
    if (mode === "multiple") {
      const days = sel.kind === "set" ? sel.days : [];
      return emit({ kind: "set", days: days.includes(n) ? days.filter((d) => d !== n) : [...days, n] });
    }
    const r = sel.kind === "range" ? sel : { from: undefined, to: undefined };
    if (r.from == null || r.to != null) return emit({ kind: "range", from: n });
    emit(n < r.from ? { kind: "range", from: n, to: r.from } : { kind: "range", from: r.from, to: n });
  };

  const pickPeriod = (p: CalendarPeriod) => {
    if (allOff) return;
    const anchor = visible(focusDay) ? focusDay : visible(selStart) ? selStart : visible(today) ? today : first;
    let [a, b] = periodRange(cal, anchor, p);
    if (disabled === "past") a = Math.max(a, today);
    if (disabled === "future") b = Math.min(b, today);
    if (a > b) return;
    setPeriod(p);
    if (mode === "range") emit({ kind: "range", from: a, to: b });
    else if (mode === "single") emit({ kind: "set", days: [a] });
    else emit({ kind: "set", days: Array.from({ length: b - a + 1 }, (_, i) => a + i).filter((d) => !isOff(d)) });
    setFocusDay(a);
    if (!visible(a)) goTo(a, a < first ? -1 : 1);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    const at = t.dataset.day ? Number(t.dataset.day) : null;
    if (at == null || allOff) return;
    const sign = rtl ? -1 : 1;
    const dom = ymd(cal, at).d;
    let next: number | null = null;
    switch (e.key) {
      case "ArrowLeft":
        next = at - sign;
        break;
      case "ArrowRight":
        next = at + sign;
        break;
      case "ArrowUp":
        next = at - 7;
        break;
      case "ArrowDown":
        next = at + 7;
        break;
      case "Home":
        next = at - ((weekdayOf(at) - weekStart + 7) % 7);
        break;
      case "End":
        next = at + (6 - ((weekdayOf(at) - weekStart + 7) % 7));
        break;
      case "PageUp":
      case "PageDown": {
        const k = e.key === "PageUp" ? -1 : 1;
        const ms = e.shiftKey ? shiftYears(cal, monthStart(cal, at), k) : addMonths(cal, monthStart(cal, at), k);
        next = ms + Math.min(dom, monthLength(cal, ms)) - 1;
        break;
      }
      case "Enter":
      case " ":
        e.preventDefault();
        pick(at);
        return;
      default:
        return;
    }
    e.preventDefault();
    kbRef.current = true;
    setFocusDay(next);
    if (mode === "range" && sel.kind === "range" && sel.from != null && sel.to == null) setHover(next);
    if (next < first) goTo(monthStart(cal, next), -1);
    else if (next >= end) goTo(addMonths(cal, monthStart(cal, next), -(count - 1)), 1);
  };

  // Range preview: the pending range while choosing its end.
  const pending = mode === "range" && sel.kind === "range" && sel.from != null && sel.to == null && hover != null;
  const rFrom = sel.kind === "range" ? sel.from : undefined;
  const rTo = sel.kind === "range" ? sel.to : undefined;
  const pFrom = pending ? Math.min(rFrom!, hover!) : undefined;
  const pTo = pending ? Math.max(rFrom!, hover!) : undefined;
  const daySet = useMemo(() => new Set(sel.kind === "set" ? sel.days : []), [sel]);

  const monthLabel = dtf(locale, cal, nu, { month: "long", year: "numeric", ...(cal === "japanese" ? { era: "short" } : {}) });
  const fullLabel = dtf(locale, cal, nu, { dateStyle: "full" });
  const shortFmt = dtf(locale, cal, nu, { weekday: "short" });
  // Some locales' "short" weekdays are whole words (Arabic, Persian): fall back to narrow ones.
  const shortFits = layout !== "compact" && Array.from({ length: 7 }, (_, i) => shortFmt.format(utc(3 + i)).length).every((n) => n <= 4);
  const weekdayFmt = shortFits ? shortFmt : dtf(locale, cal, nu, { weekday: "narrow" });
  const weekdayLong = dtf(locale, cal, nu, { weekday: "long" });
  const numFmt = useMemo(() => {
    try {
      return new Intl.NumberFormat(locale, { numberingSystem: nu, useGrouping: false });
    } catch {
      return new Intl.NumberFormat(undefined, { useGrouping: false });
    }
  }, [locale, nu]);
  const weekdays = Array.from({ length: 7 }, (_, i) => 3 + ((weekStart + i) % 7)); // 1970-01-04 was a Sunday

  const navBtn = "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 disabled:pointer-events-none disabled:opacity-40";

  return (
    <div
      ref={rootRef}
      data-slot="calendar"
      data-mode={mode}
      data-layout={layout}
      data-disabled={allOff || undefined}
      lang={locale}
      dir={dir}
      className={cn("relative w-fit max-w-full rounded-xl border border-border bg-card", sz.pad, allOff && "opacity-55", className)}
      {...props}
    >
      {periods && (
        <div data-slot="calendar-periods" role="group" aria-label="Quick select" className="mb-3 inline-flex max-w-full rounded-lg bg-muted p-0.5">
          {(["day", "month", "quarter", "year"] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={period === p}
              disabled={allOff}
              data-sound="select"
              onClick={() => pickPeriod(p)}
              className={cn(
                "relative rounded-md px-3 font-medium outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/25 disabled:pointer-events-none",
                layout === "compact" ? "h-6 text-xs" : "h-7 text-[13px]",
                period === p ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {period === p && <motion.span layoutId={`cal-period-${uid}`} className="absolute inset-0 rounded-md bg-background k-raise" transition={reduced ? { duration: 0 } : morphSpring} />}
              <span className="relative">{periodLabel(locale, p)}</span>
            </button>
          ))}
        </div>
      )}

      <div data-slot="calendar-months" onKeyDown={onKeyDown} onMouseLeave={() => setHover(null)} className={cn("flex flex-col sm:flex-row sm:items-start", sz.gap)}>
        {months.map((ms, mi) => {
          const len = monthLength(cal, ms);
          const lead = (weekdayOf(ms) - weekStart + 7) % 7;
          const cells: (number | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: len }, (_, i) => ms + i)];
          while (cells.length % 7) cells.push(null);
          const rows: (number | null)[][] = [];
          for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
          const label = monthLabel.format(utc(ms));
          const isFirst = mi === 0;
          const isLast = mi === months.length - 1;
          const slide = reduced ? 0 : dirRef.current * (rtl ? -12 : 12);
          return (
            <div key={mi} data-slot="calendar-month" className="flex min-w-0 flex-col">
              <div data-slot="calendar-caption" className={cn("flex items-center gap-1", sz.caption)}>
                {isFirst ? (
                  <button type="button" aria-label="Previous month" className={navBtn} disabled={allOff} data-sound="tap" onClick={() => goTo(addMonths(cal, first, -1), -1)}>
                    <ChevronRight className="size-4 rotate-180 rtl:-scale-x-100" />
                  </button>
                ) : (
                  <span aria-hidden className="size-8 shrink-0" />
                )}
                <Caption
                  cal={cal}
                  locale={locale}
                  nu={nu}
                  start={ms}
                  label={label}
                  layout={captionLayout}
                  disabled={allOff}
                  live={isFirst}
                  onPick={(s) => goTo(addMonths(cal, s, -mi), s < ms ? -1 : 1)}
                />
                {isLast ? (
                  <button type="button" aria-label="Next month" className={navBtn} disabled={allOff} data-sound="tap" onClick={() => goTo(addMonths(cal, first, 1), 1)}>
                    <ChevronRight className="size-4 rtl:-scale-x-100" />
                  </button>
                ) : (
                  <span aria-hidden className="size-8 shrink-0" />
                )}
              </div>

              <motion.div
                key={`${cal}:${ms}`}
                role="grid"
                aria-label={label}
                aria-multiselectable={mode !== "single" || undefined}
                aria-disabled={allOff || undefined}
                data-slot="calendar-grid"
                className="mt-2"
                initial={mounted.current ? { opacity: 0, x: slide } : false}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: DUR.base, ease: EASE }}
              >
                <div role="row" data-slot="calendar-weekdays" className="grid grid-cols-7">
                  {weekdays.map((n) => (
                    <div key={n} role="columnheader" aria-label={weekdayLong.format(utc(n))} className={cn("flex items-center justify-center font-normal text-muted-foreground select-none", sz.weekday)}>
                      {weekdayFmt.format(utc(n))}
                    </div>
                  ))}
                </div>
                {rows.map((row, ri) => (
                  <div key={ri} role="row" data-slot="calendar-week" className="grid grid-cols-7">
                    {row.map((n, ci) => {
                      if (n == null) return <div key={ci} role="gridcell" className={sz.cell} />;
                      const single = daySet.has(n);
                      const isStart = rFrom != null && n === rFrom;
                      const isEnd = rTo != null && n === rTo;
                      const inRange = rFrom != null && rTo != null && n > rFrom && n < rTo;
                      const inPreview = pending && n >= pFrom! && n <= pTo!;
                      const selected = single || isStart || isEnd;
                      const off = isOff(n);
                      // The tinted band behind a range: half-cells at the ends, rounded at row edges.
                      const bandStart = (rTo != null && rTo !== rFrom && isStart) || (pending && n === pFrom && pFrom !== pTo);
                      const bandEnd = (rTo != null && rTo !== rFrom && isEnd) || (pending && n === pTo && pFrom !== pTo);
                      const bandMid = inRange || (inPreview && n !== pFrom && n !== pTo);
                      return (
                        <div key={ci} role="gridcell" aria-selected={selected || inRange || undefined} data-slot="calendar-day" className="relative flex items-center justify-center">
                          {(bandStart || bandEnd || bandMid) && (
                            <span
                              aria-hidden
                              className={cn(
                                "absolute inset-y-0",
                                inPreview && !inRange ? "bg-secondary/60" : "bg-secondary",
                                bandMid && "inset-x-0",
                                bandStart && !bandEnd && "start-1/2 end-0",
                                bandEnd && !bandStart && "start-0 end-1/2",
                                bandMid && ci === 0 && "rounded-s-md",
                                bandMid && ci === 6 && "rounded-e-md",
                              )}
                            />
                          )}
                          <CalendarDayButton
                            day={fromNum(n)}
                            data-day={n}
                            layout={layout}
                            selected={selected}
                            rangeMiddle={inRange}
                            today={n === today}
                            previewEnd={pending && n === hover}
                            tabIndex={n === tabDay && !allOff ? 0 : -1}
                            disabled={allOff}
                            aria-disabled={off || undefined}
                            aria-label={fullLabel.format(utc(n))}
                            onClick={() => {
                              setFocusDay(n);
                              pick(n);
                            }}
                            onMouseEnter={() => mode === "range" && setHover(n)}
                            onFocus={() => setFocusDay(n)}
                          >
                            {numFmt.format(ymd(cal, n).d)}
                          </CalendarDayButton>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </motion.div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- caption */

const selectCls =
  "h-8 cursor-pointer appearance-none rounded-md bg-transparent ps-2 pe-6 text-sm font-medium text-foreground outline-none transition-colors duration-150 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/25 disabled:pointer-events-none [&>option]:bg-popover [&>option]:text-foreground";

function Caption({
  cal,
  locale,
  nu,
  start,
  label,
  layout,
  disabled,
  live,
  onPick,
}: {
  cal: string;
  locale: string;
  nu?: string;
  start: number;
  label: string;
  layout: CalendarCaptionLayout;
  disabled: boolean;
  live: boolean;
  onPick: (monthStart: number) => void;
}) {
  const showMonths = layout === "dropdown" || layout === "dropdown-months";
  const showYears = layout === "dropdown" || layout === "dropdown-years";
  const monthOpts = useMemo(() => {
    if (!showMonths) return [];
    const out: number[] = [];
    let s = yearStart(cal, start);
    for (let i = 0; i < 13; i++) {
      out.push(s);
      s += monthLength(cal, s);
      if (ymd(cal, s).m === 1) break;
    }
    return out;
  }, [cal, start, showMonths]);
  const yearOpts = useMemo(() => {
    if (!showYears) return [];
    const out: { k: number; s: number }[] = [];
    for (let k = -60; k <= 15; k++) out.push({ k, s: shiftYears(cal, start, k) });
    return out;
  }, [cal, start, showYears]);

  if (layout === "label") {
    return (
      <div data-slot="calendar-caption-label" aria-live={live ? "polite" : undefined} className="min-w-0 flex-1 truncate text-center text-sm font-medium" title={label}>
        {label}
      </div>
    );
  }
  const monthFmt = dtf(locale, cal, nu, { month: "long" });
  const yearFmt = dtf(locale, cal, nu, { year: "numeric", ...(cal === "japanese" || cal === "roc" ? { era: "short" } : {}) });
  return (
    <div data-slot="calendar-caption-dropdowns" className="flex min-w-0 flex-1 items-center justify-center gap-0.5">
      {showMonths ? (
        <span className="relative inline-flex min-w-0">
          <select aria-label="Month" className={cn(selectCls, "min-w-0")} value={start} disabled={disabled} onChange={(e) => onPick(Number(e.target.value))}>
            {monthOpts.map((s) => (
              <option key={s} value={s}>
                {monthFmt.format(utc(s))}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute end-1.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        </span>
      ) : (
        <span className="px-1 text-sm font-medium">{monthFmt.format(utc(start))}</span>
      )}
      {showYears ? (
        <span className="relative inline-flex min-w-0">
          <select aria-label="Year" className={cn(selectCls, "min-w-0")} value={0} disabled={disabled} onChange={(e) => onPick(shiftYears(cal, start, Number(e.target.value)))}>
            {yearOpts.map(({ k, s }) => (
              <option key={k} value={k}>
                {yearFmt.format(utc(s))}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute end-1.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        </span>
      ) : (
        <span className="px-1 text-sm font-medium">{yearFmt.format(utc(start))}</span>
      )}
      <span className="sr-only" aria-live={live ? "polite" : undefined}>
        {label}
      </span>
    </div>
  );
}
