// Resizable (Kobra): panels separated by a draggable handle. Our own panel engine (no
// react-resizable-panels): ResizablePanelGroup lays its panels out in a row or column, sized in
// percent; ResizablePanel takes defaultSize, minSize, maxSize and `collapsible` (dragging past
// half its minimum folds it to collapsedSize); ResizableHandle is the divider, a
// role="separator" you can drag with a pointer (mouse, pen, touch), move with the arrow keys
// (Home/End jump to the limits, Enter folds a collapsible panel), or double-click to restore the
// default split. `snap` (a step in percent, e.g. 25) makes the divider settle on stops. RTL flips
// horizontal dragging and the arrow keys. Panels and handles must be direct children of the group.
import {
  Children,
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
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { GripVertical } from "@/components/icons-kobra";
import { cn, useControllableState } from "./_shared";

type Direction = "horizontal" | "vertical";

interface PanelSpec {
  id: string;
  defaultSize?: number;
  minSize: number;
  maxSize: number;
  collapsible: boolean;
  collapsedSize: number;
}

interface GroupCtx {
  direction: Direction;
  sizes: number[];
  specs: PanelSpec[];
  dragging: number | null;
  groupId: string;
  startDrag: (handle: number, e: ReactPointerEvent<HTMLElement>) => void;
  nudge: (handle: number, delta: number | "min" | "max" | "toggle") => void;
  reset: (handle: number) => void;
  snap: number;
  keyboardStep: number;
}

const Group = createContext<GroupCtx | null>(null);
const Index = createContext(-1);

function useGroup() {
  const ctx = useContext(Group);
  if (!ctx) throw new Error("Resizable parts must sit inside ResizablePanelGroup");
  return ctx;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round = (n: number) => Math.round(n * 100) / 100;

/** Spread the sizes: given defaults first, the rest share what's left. */
function initialSizes(specs: PanelSpec[]): number[] {
  const given = specs.reduce((n, s) => n + (s.defaultSize ?? 0), 0);
  const free = specs.filter((s) => s.defaultSize === undefined).length;
  const share = free ? Math.max(0, 100 - given) / free : 0;
  const raw = specs.map((s) => s.defaultSize ?? share);
  const sum = raw.reduce((a, b) => a + b, 0) || 1;
  return raw.map((n) => (n / sum) * 100);
}

export interface ResizablePanelGroupProps extends Omit<ComponentProps<"div">, "dir"> {
  direction?: Direction;
  /** Snap step for the dividers, in percent of the group (0 = off). */
  snap?: number;
  /** Arrow-key step, in percent (Shift doubles it). */
  keyboardStep?: number;
  /** Panel sizes in percent, to control the layout; pair with onLayout. */
  layout?: number[];
  onLayout?: (sizes: number[]) => void;
}

export function ResizablePanelGroup({ direction = "horizontal", snap = 0, keyboardStep = 5, layout, onLayout, className, children, ...props }: ResizablePanelGroupProps) {
  const groupId = useId();
  const root = useRef<HTMLDivElement>(null);

  // Walk the children: panels get indexes 0…n-1, a handle gets the index of the panel before it.
  const { specs, items } = useMemo(() => {
    const specs: PanelSpec[] = [];
    const items: ReactNode[] = [];
    let panel = -1;
    Children.toArray(children).forEach((child) => {
      if (isValidElement(child) && child.type === ResizablePanel) {
        panel++;
        const p = child.props as ResizablePanelProps;
        specs.push({
          id: p.id ?? `${groupId}-p${panel}`,
          defaultSize: p.defaultSize,
          minSize: p.minSize ?? 0,
          maxSize: p.maxSize ?? 100,
          collapsible: p.collapsible ?? false,
          collapsedSize: p.collapsedSize ?? 0,
        });
        items.push(
          <Index.Provider key={child.key ?? `p${panel}`} value={panel}>
            {child}
          </Index.Provider>,
        );
      } else if (isValidElement(child) && child.type === ResizableHandle) {
        items.push(
          <Index.Provider key={child.key ?? `h${panel}`} value={panel}>
            {child}
          </Index.Provider>,
        );
      } else items.push(child);
    });
    return { specs, items };
  }, [children, groupId]);

  const specKey = specs.map((s) => `${s.defaultSize}:${s.minSize}:${s.maxSize}`).join("|");
  const defaults = useMemo(() => initialSizes(specs), [specKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sizes, setSizes] = useControllableState<number[]>({ value: layout, defaultValue: defaults, onChange: onLayout });
  useEffect(() => setSizes((prev) => (prev.length === defaults.length ? prev : defaults)), [defaults, setSizes]);

  const sizesRef = useRef(sizes);
  sizesRef.current = sizes;
  const specsRef = useRef(specs);
  specsRef.current = specs;

  /** Move divider `h` (between panels h and h+1) to put panel h at `target` percent. */
  const place = useCallback(
    (h: number, target: number, from: number[], snapStep: number) => {
      const specs = specsRef.current;
      const a = specs[h];
      const b = specs[h + 1];
      if (!a || !b) return from;
      const pair = from[h]! + from[h + 1]!;
      const before = from.slice(0, h).reduce((n, v) => n + v, 0);
      let next = target;
      if (snapStep > 0) next = Math.round((before + next) / snapStep) * snapStep - before;
      // Collapse past half the minimum; otherwise respect both panels' limits.
      if (a.collapsible && next < a.minSize / 2) next = a.collapsedSize;
      else if (b.collapsible && pair - next < b.minSize / 2) next = pair - b.collapsedSize;
      else next = clamp(next, Math.max(a.minSize, pair - b.maxSize), Math.min(a.maxSize, pair - b.minSize));
      const out = from.slice();
      out[h] = round(next);
      out[h + 1] = round(pair - next);
      return out;
    },
    [],
  );

  const [dragging, setDragging] = useState<number | null>(null);

  const startDrag = useCallback(
    (h: number, e: ReactPointerEvent<HTMLElement>) => {
      const el = root.current;
      if (!el || e.button !== 0) return;
      e.preventDefault();
      const handle = e.currentTarget;
      handle.setPointerCapture(e.pointerId);
      const rect = el.getBoundingClientRect();
      const total = direction === "horizontal" ? rect.width : rect.height;
      const rtl = direction === "horizontal" && getComputedStyle(el).direction === "rtl";
      const start = direction === "horizontal" ? e.clientX : e.clientY;
      const from = sizesRef.current.slice();
      setDragging(h);
      const prevCursor = document.body.style.cursor;
      document.body.style.cursor = direction === "horizontal" ? "col-resize" : "row-resize";
      const move = (ev: PointerEvent) => {
        const now = direction === "horizontal" ? ev.clientX : ev.clientY;
        const delta = (((now - start) * (rtl ? -1 : 1)) / Math.max(1, total)) * 100;
        setSizes(place(h, from[h]! + delta, from, snap));
      };
      const end = () => {
        setDragging(null);
        document.body.style.cursor = prevCursor;
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("pointercancel", end);
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    },
    [direction, place, snap, setSizes],
  );

  const nudge = useCallback(
    (h: number, delta: number | "min" | "max" | "toggle") => {
      setSizes((cur) => {
        const a = specsRef.current[h];
        if (!a) return cur;
        if (delta === "min") return place(h, 0, cur, 0);
        if (delta === "max") return place(h, 100, cur, 0);
        if (delta === "toggle") {
          if (!a.collapsible) return cur;
          const collapsed = cur[h]! <= a.collapsedSize + 0.01;
          return place(h, collapsed ? Math.max(a.minSize, defaults[h] ?? a.minSize) : a.collapsedSize, cur, 0);
        }
        // With snapping on, a key press moves to the next stop.
        if (snap > 0) {
          const before = cur.slice(0, h).reduce((n, v) => n + v, 0);
          const pos = before + cur[h]!;
          const stop = delta > 0 ? Math.floor(pos / snap + 1e-6) * snap + snap : Math.ceil(pos / snap - 1e-6) * snap - snap;
          return place(h, stop - before, cur, snap);
        }
        return place(h, cur[h]! + delta, cur, 0);
      });
    },
    [defaults, place, snap, setSizes],
  );

  const reset = useCallback(
    (h: number) =>
      setSizes((cur) => {
        const out = cur.slice();
        const pair = cur[h]! + cur[h + 1]!;
        const want = (defaults[h] ?? 50) + (defaults[h + 1] ?? 50) || 1;
        out[h] = round((pair * (defaults[h] ?? 50)) / want);
        out[h + 1] = round(pair - out[h]!);
        return out;
      }),
    [defaults, setSizes],
  );

  const ctx = useMemo<GroupCtx>(
    () => ({ direction, sizes, specs, dragging, groupId, startDrag, nudge, reset, snap, keyboardStep }),
    [direction, sizes, specs, dragging, groupId, startDrag, nudge, reset, snap, keyboardStep],
  );

  return (
    <Group.Provider value={ctx}>
      <div
        ref={root}
        data-slot="resizable-panel-group"
        data-direction={direction}
        data-dragging={dragging !== null || undefined}
        className={cn("flex size-full min-h-0 min-w-0 overflow-hidden", direction === "vertical" && "flex-col", dragging !== null && "select-none", className)}
        {...props}
      >
        {items}
      </div>
    </Group.Provider>
  );
}

export interface ResizablePanelProps extends ComponentProps<"div"> {
  /** Starting size, in percent of the group. */
  defaultSize?: number;
  minSize?: number;
  maxSize?: number;
  /** Fold to `collapsedSize` when dragged well below minSize. */
  collapsible?: boolean;
  collapsedSize?: number;
}

export function ResizablePanel({ className, style, defaultSize: _d, minSize: _min, maxSize: _max, collapsible: _c, collapsedSize: _cs, id: _id, ...props }: ResizablePanelProps) {
  const { sizes, specs, dragging, snap } = useGroup();
  const i = useContext(Index);
  const size = sizes[i] ?? 0;
  const spec = specs[i];
  const collapsed = !!spec?.collapsible && size <= spec.collapsedSize + 0.01;
  // Ease to keyboard, snap and reset moves; follow the pointer exactly while dragging freely.
  const animate = dragging === null || snap > 0;
  return (
    <div
      id={spec?.id}
      data-slot="resizable-panel"
      data-size={Math.round(size)}
      data-collapsed={collapsed || undefined}
      className={cn("relative min-h-0 min-w-0 overflow-hidden", animate && "transition-[flex-grow] duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none", className)}
      style={{ flexGrow: size, flexShrink: 1, flexBasis: 0, ...style }}
      {...props}
    />
  );
}

export interface ResizableHandleProps extends ComponentProps<"div"> {
  /** Show a grip on the divider. */
  withHandle?: boolean;
  /** A round chip on the divider instead of the grip, e.g. "01". */
  label?: ReactNode;
}

export function ResizableHandle({ className, withHandle = false, label, onKeyDown, onDoubleClick, ...props }: ResizableHandleProps) {
  const { direction, sizes, specs, dragging, startDrag, nudge, reset, keyboardStep } = useGroup();
  const h = useContext(Index);
  const a = specs[h];
  const b = specs[h + 1];
  const horizontal = direction === "horizontal";
  const pair = (sizes[h] ?? 0) + (sizes[h + 1] ?? 0);
  const min = a && b ? Math.max(a.collapsible ? a.collapsedSize : a.minSize, pair - b.maxSize) : 0;
  const max = a && b ? Math.min(a.maxSize, pair - (b.collapsible ? b.collapsedSize : b.minSize)) : 100;

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;
    const rtl = horizontal && getComputedStyle(e.currentTarget).direction === "rtl";
    const step = e.shiftKey ? keyboardStep * 2 : keyboardStep;
    const map: Record<string, number | "min" | "max" | "toggle" | undefined> = horizontal
      ? { ArrowLeft: rtl ? step : -step, ArrowRight: rtl ? -step : step, Home: "min", End: "max", Enter: "toggle" }
      : { ArrowUp: -step, ArrowDown: step, Home: "min", End: "max", Enter: "toggle" };
    const action = map[e.key];
    if (action === undefined) return;
    e.preventDefault();
    nudge(h, action);
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      data-slot="resizable-handle"
      data-sound="tick"
      data-dragging={dragging === h || undefined}
      aria-orientation={horizontal ? "vertical" : "horizontal"}
      aria-controls={a?.id}
      aria-valuenow={Math.round(sizes[h] ?? 0)}
      aria-valuemin={Math.round(min)}
      aria-valuemax={Math.round(max)}
      aria-label={props["aria-label"] ?? "Resize panels"}
      onPointerDown={(e) => startDrag(h, e)}
      onKeyDown={keys}
      onDoubleClick={(e) => {
        onDoubleClick?.(e);
        reset(h);
      }}
      className={cn(
        "group/handle relative z-10 flex shrink-0 touch-none items-center justify-center bg-border outline-none transition-colors duration-150 select-none",
        "hover:bg-strong focus-visible:bg-foreground data-[dragging]:bg-foreground",
        // A wider invisible hit area than the 1px line (wider still for touch).
        "after:absolute",
        horizontal
          ? "w-px cursor-col-resize after:inset-y-0 after:-inset-x-1.5 pointer-coarse:after:-inset-x-3"
          : "h-px cursor-row-resize after:inset-x-0 after:-inset-y-1.5 pointer-coarse:after:-inset-y-3",
        className,
      )}
      {...props}
    >
      {label != null ? (
        <span className="pointer-events-none relative z-10 flex h-6 min-w-6 items-center justify-center rounded-full bg-background px-1.5 font-mono text-[11px] text-muted-foreground tabular-nums k-raise transition-transform duration-150 group-data-[dragging]/handle:scale-110 motion-reduce:transition-none">
          {label}
        </span>
      ) : withHandle ? (
        <span className={cn("pointer-events-none relative z-10 flex items-center justify-center rounded-full bg-background text-muted-foreground k-raise", horizontal ? "h-7 w-4" : "h-4 w-7")}>
          <GripVertical weight="bold" className={cn("size-3", !horizontal && "rotate-90")} />
        </span>
      ) : null}
    </div>
  );
}
