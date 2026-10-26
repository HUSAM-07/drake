// Chart (Kobra): composable data visualisations in plain SVG (no charting library). Six parts:
// ChartContainer holds the data, the series config (label + token colour, e.g. "var(--chart-3)")
// and the `type` (line, area, bar by default, pie); Chart draws the plot; ChartTooltip and
// ChartTooltipContent show the values under the pointer or focus; ChartLegend and
// ChartLegendContent list the series and toggle them. Gradient fills from the series colour,
// dashed grid lines, tertiary axis labels, a hover crosshair (or band, or lifted slice), a draw-in
// entry that runs once in view, width from a ResizeObserver, keyboard-focusable points (arrows,
// Home/End) with aria labels, and empty / all-hidden states.
import {
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { ChartBar } from "@/components/icons-kobra";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";

export type ChartType = "line" | "area" | "bar" | "pie";
export type ChartRow = Record<string, string | number>;

export interface ChartSeries {
  label: string;
  /** Any CSS colour; use tokens: "var(--chart-3)". */
  color: string;
  /** Bars and areas fade from the colour (default) or stay solid. */
  fill?: "gradient" | "solid";
}
export type ChartConfig = Record<string, ChartSeries>;

interface Active {
  i: number;
  /** Anchor in container pixels. */
  x: number;
  y: number;
  /** Show the tooltip on the left of the anchor (it sits in the right half). */
  flip: boolean;
}

interface ChartCtx {
  uid: string;
  config: ChartConfig;
  data: ChartRow[];
  index: string;
  type: ChartType;
  height: number;
  keys: string[];
  hidden: Set<string>;
  toggle: (key: string) => void;
  showAll: () => void;
  active: Active | null;
  setActive: (a: Active | null) => void;
  format: (v: number) => string;
}

const Ctx = createContext<ChartCtx | null>(null);

export function useChart() {
  const c = useContext(Ctx);
  if (!c) throw new Error("Chart parts must sit inside <ChartContainer>.");
  return c;
}

const defaultFormat = (v: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 1, notation: Math.abs(v) >= 100000 ? "compact" : "standard" }).format(v);

/** Slice colours for pie charts: the row's own config entry, else the chart hues in turn. */
function sliceColor(config: ChartConfig, label: string, i: number) {
  return config[label]?.color ?? `var(--chart-${(i % 7) + 1})`;
}

/* ----------------------------------------------------------------------------- container */

export interface ChartContainerProps extends Omit<ComponentProps<"div">, "children"> {
  config: ChartConfig;
  data: ChartRow[];
  /** The category key on each row (the x axis, or the slice name). Defaults to the first non-series key. */
  index?: string;
  type?: ChartType;
  /** Plot height in pixels. */
  height?: number;
  valueFormatter?: (v: number) => string;
  /** Defaults to a legend, the plot and a tooltip. */
  children?: ReactNode;
}

export function ChartContainer({ config, data, index, type = "bar", height = 240, valueFormatter, className, style, children, ...props }: ChartContainerProps) {
  const raw = useId();
  const uid = `chart-${raw.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const keys = useMemo(() => Object.keys(config).filter((k) => data.length === 0 || data.some((r) => typeof r[k] === "number")), [config, data]);
  const indexKey = index ?? (data[0] ? (Object.keys(data[0]).find((k) => !(k in config)) ?? "name") : "name");
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [active, setActive] = useState<Active | null>(null);
  // A different chart type means a different legend (series vs slices): start fully shown.
  useEffect(() => {
    setHidden(new Set());
    setActive(null);
  }, [type]);
  const toggle = useCallback((key: string) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const showAll = useCallback(() => setHidden(new Set()), []);
  const vars = Object.fromEntries(Object.entries(config).map(([k, s]) => [`--series-${k}`, s.color])) as CSSProperties;
  const value: ChartCtx = { uid, config, data, index: indexKey, type, height, keys, hidden, toggle, showAll, active, setActive, format: valueFormatter ?? defaultFormat };
  return (
    <Ctx.Provider value={value}>
      <div data-slot="chart" data-chart={uid} data-type={type} className={cn("relative flex w-full min-w-0 flex-col gap-3 text-xs", className)} style={{ ...vars, ...style }} {...props}>
        {children ?? (
          <>
            <ChartLegend />
            <Chart />
            <ChartTooltip />
          </>
        )}
      </div>
    </Ctx.Provider>
  );
}

/* ---------------------------------------------------------------------------- geometry */

function niceTicks(max: number, count = 4) {
  if (!(max > 0)) return { top: 1, ticks: [0, 1] };
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  const top = step * Math.ceil(max / step);
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  return { top, ticks };
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0 || w <= 0) return "";
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

function smoothPath(pts: [number, number][]) {
  if (!pts.length) return "";
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]!;
    const [x1, y1] = pts[i]!;
    const mx = (x0 + x1) / 2;
    d += `C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
  }
  return d;
}

function slicePath(cx: number, cy: number, r: number, a0: number, a1: number) {
  if (a1 - a0 >= Math.PI * 2 - 1e-6) {
    return `M${cx},${cy - r}A${r},${r} 0 1 1 ${cx},${cy + r}A${r},${r} 0 1 1 ${cx},${cy - r}Z`;
  }
  const p = (a: number) => `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
  return `M${cx},${cy}L${p(a0)}A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)}Z`;
}

/** Width of an element, kept current by a ResizeObserver. */
function useWidth(ref: React.RefObject<HTMLElement | null>) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

/** 0 → 1 over the entry, once the plot is in view; restarts when `key` changes. */
function useEntry(start: boolean, reduced: boolean | null, key: string) {
  const [p, setP] = useState(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) {
      setP(1);
      return;
    }
    if (!start) return;
    setP(0);
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 700);
      setP(1 - (1 - k) ** 3);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [start, reduced, key]);
  return p;
}

/* -------------------------------------------------------------------------------- plot */

export interface ChartProps extends Omit<ComponentProps<"div">, "children"> {
  /** Pie charts: which series to slice. Defaults to the first visible one. */
  dataKey?: string;
  /** Accessible name for the plot. */
  label?: string;
}

const M = { top: 10, right: 10, bottom: 26, left: 40 };

export function Chart({ dataKey, label, className, style, ...props }: ChartProps) {
  const ctx = useChart();
  const { uid, config, data, index, type, height, keys, hidden, active, setActive, format, showAll } = ctx;
  const ref = useRef<HTMLDivElement>(null);
  const width = useWidth(ref);
  const inView = useInView(ref, { once: true, margin: "0px 0px -40px 0px" });
  const reduced = useReducedMotion();
  const p = useEntry(inView && width > 0, reduced, type);
  const pointRefs = useRef<(SVGElement | null)[]>([]);

  const isPie = type === "pie";
  const visible = keys.filter((k) => !hidden.has(k));
  const pieKey = dataKey ?? visible[0] ?? keys[0];
  const pieRows = data.map((r, i) => ({ label: String(r[index]), value: Math.max(0, Number(r[pieKey ?? ""]) || 0), i })).filter((s) => !hidden.has(s.label));

  const empty = data.length === 0;
  const allHidden = !empty && (isPie ? pieRows.length === 0 || pieRows.every((s) => s.value === 0) : visible.length === 0);

  const offset = () => ({ x: ref.current?.offsetLeft ?? 0, y: ref.current?.offsetTop ?? 0 });

  // Cartesian geometry
  const n = data.length;
  const plotW = Math.max(0, width - M.left - M.right);
  const plotH = Math.max(0, height - M.top - M.bottom);
  const maxV = Math.max(0, ...data.flatMap((r) => visible.map((k) => Number(r[k]) || 0)));
  const { top, ticks } = niceTicks(maxV);
  const yOf = (v: number) => M.top + plotH - (v / top) * plotH;
  const band = n ? plotW / n : 0;
  const xOf = (i: number) => (type === "bar" ? M.left + band * (i + 0.5) : n === 1 ? M.left + plotW / 2 : M.left + 12 + (i * (plotW - 24)) / (n - 1));
  const labelEvery = Math.max(1, Math.ceil((n * 44) / Math.max(1, plotW)));

  // Pie geometry
  const cx = width / 2;
  const cy = height / 2;
  const r = Math.max(0, Math.min(width, height) / 2 - 10);
  const total = pieRows.reduce((s, x) => s + x.value, 0);
  let acc = -Math.PI / 2;
  const slices = pieRows.map((s, j) => {
    const sweep = total ? (s.value / total) * Math.PI * 2 * p : 0;
    const a0 = acc;
    acc += sweep;
    return { ...s, j, a0, a1: acc, mid: a0 + sweep / 2, color: sliceColor(config, s.label, s.i) };
  });

  const count = isPie ? slices.length : n;
  const anchor = (i: number): Active => {
    const o = offset();
    let x: number;
    let y: number;
    if (isPie) {
      const mid = slices.find((s) => s.i === i)?.mid ?? 0;
      x = cx + Math.cos(mid) * r * 0.6;
      y = cy + Math.sin(mid) * r * 0.6;
    } else {
      const row = data[i];
      x = xOf(i);
      y = yOf(row ? Math.max(0, ...visible.map((k) => Number(row[k]) || 0)) : 0);
    }
    return { i, x: o.x + x, y: o.y + y, flip: x > width * 0.55 };
  };

  const ariaFor = (i: number) => {
    const row = data[i];
    if (!row) return "";
    if (isPie) {
      const s = pieRows.find((x) => x.i === i);
      return s ? `${s.label}: ${format(s.value)} (${total ? Math.round((s.value / total) * 100) : 0}%)` : "";
    }
    return `${row[index]}: ${visible.map((k) => `${config[k]?.label ?? k} ${format(Number(row[k]) || 0)}`).join(", ")}`;
  };

  const order = isPie ? slices.map((s) => s.i) : data.map((_, i) => i);
  const focusAt = (pos: number) => {
    const i = order[(pos + order.length) % order.length];
    if (i === undefined) return;
    pointRefs.current[i]?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const pos = order.indexOf(i);
    const map: Record<string, number> = { ArrowRight: pos + 1, ArrowDown: pos + 1, ArrowLeft: pos - 1, ArrowUp: pos - 1, Home: 0, End: order.length - 1 };
    if (e.key in map) {
      e.preventDefault();
      focusAt(map[e.key]!);
    } else if (e.key === "Escape") {
      setActive(null);
      (e.currentTarget as SVGElement).blur();
    }
  };
  const tabStop = active ? active.i : order[0];
  const pointProps = (i: number) => ({
    ref: (el: SVGElement | null) => {
      pointRefs.current[i] = el;
    },
    tabIndex: i === tabStop ? 0 : -1,
    role: "img",
    "aria-label": ariaFor(i),
    "data-slot": "chart-point",
    onPointerEnter: () => setActive(anchor(i)),
    onPointerDown: () => setActive(anchor(i)),
    onFocus: () => setActive(anchor(i)),
    onBlur: () => setActive(null),
    onKeyDown: (e: KeyboardEvent) => onKey(e, i),
    className: "outline-none",
  });

  const gradId = (k: string) => `${uid}-g-${k}`;
  const clipId = `${uid}-clip`;
  const series = (k: string) => `var(--series-${k})`;

  let body: ReactNode = null;
  if (width > 0 && !empty && !allHidden && count > 0) {
    if (isPie) {
      body = (
        <g>
          {slices.map((s) => {
            const on = active?.i === s.i;
            const dx = on && !reduced ? Math.cos(s.mid) * 5 : 0;
            const dy = on && !reduced ? Math.sin(s.mid) * 5 : 0;
            return (
              <path
                key={s.label}
                d={slicePath(cx, cy, r, s.a0, s.a1)}
                transform={`translate(${dx} ${dy})`}
                style={{ fill: s.color, stroke: "var(--card)", strokeWidth: 2, opacity: active && !on ? 0.55 : 1, transition: "transform 150ms, opacity 150ms" }}
                {...pointProps(s.i)}
                className="outline-none focus-visible:[stroke-width:3]"
              />
            );
          })}
        </g>
      );
    } else {
      const barW = visible.length ? Math.max(2, Math.min(36, (band * 0.72 - (visible.length - 1) * 4) / visible.length)) : 0;
      const groupW = visible.length * barW + (visible.length - 1) * 4;
      body = (
        <>
          <defs>
            {visible.map((k) => (
              <linearGradient key={k} id={gradId(k)} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style={{ stopColor: series(k), stopOpacity: type === "bar" ? 1 : 0.32 }} />
                <stop offset="100%" style={{ stopColor: series(k), stopOpacity: type === "bar" ? 0.18 : 0 }} />
              </linearGradient>
            ))}
            <clipPath id={clipId}>
              <rect x={0} y={0} width={M.left + (plotW + M.right) * p} height={height} />
            </clipPath>
          </defs>
          {/* grid + y axis */}
          <g aria-hidden="true">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={M.left} x2={M.left + plotW} y1={yOf(t)} y2={yOf(t)} style={{ stroke: "var(--border)" }} strokeDasharray={t === 0 ? undefined : "3 4"} />
                <text x={M.left - 8} y={yOf(t)} dy="0.32em" textAnchor="end" className="fill-tertiary text-[11px] tabular-nums">
                  {format(t)}
                </text>
              </g>
            ))}
            {data.map((row, i) =>
              i % labelEvery === 0 ? (
                <text key={i} x={xOf(i)} y={height - 8} textAnchor="middle" className="fill-tertiary text-[11px]">
                  {String(row[index])}
                </text>
              ) : null,
            )}
          </g>
          {/* hover band / crosshair */}
          {active && data[active.i] ? (
            type === "bar" ? (
              <rect aria-hidden="true" x={M.left + band * active.i + 2} y={M.top} width={Math.max(0, band - 4)} height={plotH} rx={6} className="fill-muted" />
            ) : (
              <line aria-hidden="true" x1={xOf(active.i)} x2={xOf(active.i)} y1={M.top} y2={M.top + plotH} style={{ stroke: "var(--border-strong)" }} strokeDasharray="3 3" />
            )
          ) : null}
          {type === "bar" ? (
            <g aria-hidden="true">
              {data.map((row, i) =>
                visible.map((k, j) => {
                  const v = Math.max(0, Number(row[k]) || 0);
                  const h = (v / top) * plotH * p;
                  const x = xOf(i) - groupW / 2 + j * (barW + 4);
                  const solid = config[k]?.fill === "solid";
                  return <path key={`${i}-${k}`} d={roundedTop(x, M.top + plotH - h, barW, h, 4)} style={{ fill: solid ? series(k) : `url(#${gradId(k)})` }} />;
                }),
              )}
            </g>
          ) : (
            <g aria-hidden="true" clipPath={`url(#${clipId})`}>
              {visible.map((k) => {
                const pts = data.map((row, i) => [xOf(i), yOf(Math.max(0, Number(row[k]) || 0))] as [number, number]);
                const line = smoothPath(pts);
                const base = M.top + plotH;
                return (
                  <g key={k}>
                    {type === "area" && config[k]?.fill !== "solid" ? <path d={`${line}L${pts[pts.length - 1]![0]},${base}L${pts[0]![0]},${base}Z`} style={{ fill: `url(#${gradId(k)})` }} /> : null}
                    {type === "area" && config[k]?.fill === "solid" ? <path d={`${line}L${pts[pts.length - 1]![0]},${base}L${pts[0]![0]},${base}Z`} style={{ fill: series(k), fillOpacity: 0.18 }} /> : null}
                    <path d={line} fill="none" style={{ stroke: series(k) }} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                  </g>
                );
              })}
            </g>
          )}
          {/* active dots */}
          {type !== "bar" && active && data[active.i] ? (
            <g aria-hidden="true">
              {visible.map((k) => (
                <circle key={k} cx={xOf(active.i)} cy={yOf(Math.max(0, Number(data[active.i]![k]) || 0))} r={4} style={{ fill: series(k), stroke: "var(--card)", strokeWidth: 2 }} />
              ))}
            </g>
          ) : null}
          {/* hit targets: one focusable column per category */}
          <g>
            {data.map((_, i) => {
              const x0 = type === "bar" ? M.left + band * i : i === 0 ? M.left : (xOf(i - 1) + xOf(i)) / 2;
              const x1 = type === "bar" ? M.left + band * (i + 1) : i === n - 1 ? M.left + plotW : (xOf(i) + xOf(i + 1)) / 2;
              return <rect key={i} x={x0} y={M.top} width={Math.max(0, x1 - x0)} height={plotH} fill="transparent" {...pointProps(i)} />;
            })}
          </g>
        </>
      );
    }
  }

  return (
    <div
      ref={ref}
      data-slot="chart-plot"
      className={cn("relative w-full min-w-0 touch-pan-y", className)}
      style={{ height, ...style }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setActive(null);
      }}
      {...props}
    >
      {empty || allHidden ? (
        <div data-slot="chart-empty" className="flex h-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border text-center">
          <ChartBar className="size-5 text-tertiary" />
          <p className="text-[13px] text-muted-foreground">{empty ? "No data for this range yet" : "Every series is hidden"}</p>
          {allHidden ? (
            <button type="button" data-sound="tap" onClick={showAll} className="rounded-md px-2 py-1 text-xs font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40">
              Show all
            </button>
          ) : null}
        </div>
      ) : (
        <svg role="group" aria-label={label ?? `${type} chart`} width={width} height={height} className="block overflow-visible select-none">
          {body}
        </svg>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------------- tooltip */

export interface ChartTooltipPayload {
  label: string;
  items: { key: string; label: string; color: string; value: number; formatted: string; percent?: number }[];
}

export interface ChartTooltipContentProps extends ComponentProps<"div"> {
  payload?: ChartTooltipPayload;
  hideLabel?: boolean;
  indicator?: "dot" | "line";
}

export function ChartTooltipContent({ payload, hideLabel = false, indicator = "dot", className, ...props }: ChartTooltipContentProps) {
  if (!payload) return null;
  return (
    <div data-slot="chart-tooltip-content" className={cn("min-w-32 rounded-lg border border-border bg-popover px-2.5 py-2 text-xs text-popover-foreground shadow-flyout", className)} {...props}>
      {hideLabel ? null : <div className="mb-1.5 font-medium text-foreground">{payload.label}</div>}
      <div className="flex flex-col gap-1">
        {payload.items.map((it) => (
          <div key={it.key} className="flex items-center gap-2">
            <span aria-hidden="true" className={cn("shrink-0", indicator === "dot" ? "size-2 rounded-[3px]" : "h-3 w-1 rounded-full")} style={{ background: it.color }} />
            <span className="text-muted-foreground">{it.label}</span>
            <span className="ms-auto ps-3 font-mono text-foreground tabular-nums">
              {it.formatted}
              {it.percent !== undefined ? <span className="text-tertiary"> · {it.percent}%</span> : null}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface ChartTooltipProps {
  /** The card to show; receives `payload`. */
  content?: ReactElement<ChartTooltipContentProps>;
  className?: string;
}

export function ChartTooltip({ content, className }: ChartTooltipProps) {
  const { active, data, index, type, config, keys, hidden, format } = useChart();
  const reduced = useReducedMotion();
  const row = active ? data[active.i] : undefined;
  let payload: ChartTooltipPayload | undefined;
  if (row) {
    const label = String(row[index]);
    if (type === "pie") {
      const k = keys.find((x) => !hidden.has(x)) ?? keys[0] ?? "";
      const total = data.filter((r) => !hidden.has(String(r[index]))).reduce((s, r) => s + (Number(r[k]) || 0), 0);
      const v = Number(row[k]) || 0;
      payload = { label, items: [{ key: k, label: config[k]?.label ?? k, color: sliceColor(config, label, active!.i), value: v, formatted: format(v), percent: total ? Math.round((v / total) * 100) : 0 }] };
    } else {
      payload = {
        label,
        items: keys.filter((k) => !hidden.has(k)).map((k) => ({ key: k, label: config[k]?.label ?? k, color: `var(--series-${k})`, value: Number(row[k]) || 0, formatted: format(Number(row[k]) || 0) })),
      };
    }
  }
  const card = isValidElement(content) ? cloneElement(content, { payload }) : <ChartTooltipContent payload={payload} />;
  return (
    <AnimatePresence>
      {active && payload ? (
        <motion.div
          key="tip"
          data-slot="chart-tooltip"
          aria-hidden="true"
          className={cn("pointer-events-none absolute start-0 top-0 z-10", className)}
          initial={{ opacity: 0, x: active.x, y: active.y }}
          animate={{ opacity: 1, x: active.x, y: active.y }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : DUR.fast, ease: EASE }}
        >
          <div className={cn("-translate-y-1/2", active.flip ? "-translate-x-[calc(100%+12px)]" : "translate-x-3")}>{card}</div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------------------ legend */

export interface ChartLegendContentProps extends ComponentProps<"div"> {
  /** Let readers hide and show series by pressing them. */
  interactive?: boolean;
}

export function ChartLegendContent({ interactive = true, className, ...props }: ChartLegendContentProps) {
  const { type, keys, config, data, index, hidden, toggle } = useChart();
  const items =
    type === "pie"
      ? data.map((r, i) => ({ key: String(r[index]), label: String(r[index]), color: sliceColor(config, String(r[index]), i) }))
      : keys.map((k) => ({ key: k, label: config[k]?.label ?? k, color: `var(--series-${k})` }));
  if (!items.length || !data.length) return null;
  return (
    <div data-slot="chart-legend-content" className={cn("flex flex-wrap items-center justify-end gap-x-1 gap-y-1", className)} {...props}>
      {items.map((it) => {
        const off = hidden.has(it.key);
        const inner = (
          <>
            <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-[3px] transition-opacity", off && "opacity-30")} style={{ background: it.color }} />
            <span className={cn("transition-colors", off ? "text-tertiary line-through" : "text-foreground-2")}>{it.label}</span>
          </>
        );
        return interactive ? (
          <button
            key={it.key}
            type="button"
            aria-pressed={!off}
            data-sound={off ? "toggleOn" : "toggleOff"}
            onClick={() => toggle(it.key)}
            className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            {inner}
          </button>
        ) : (
          <span key={it.key} className="inline-flex h-7 items-center gap-1.5 px-2 text-xs">
            {inner}
          </span>
        );
      })}
    </div>
  );
}

export interface ChartLegendProps extends Omit<ComponentProps<"div">, "content"> {
  content?: ReactElement<ChartLegendContentProps>;
}

export function ChartLegend({ content, className, ...props }: ChartLegendProps) {
  return (
    <div data-slot="chart-legend" className={cn("w-full", className)} {...props}>
      {content ?? <ChartLegendContent />}
    </div>
  );
}
