// Drawer (Kobra): a panel that slides from an edge and follows your finger, in the spirit of Vaul
// but written here on Radix Dialog (Esc, focus trap, focus return, aria) plus pointer events.
// Grab the handle (or any non-scrolling part) and drag it down to dismiss: a release past a
// quarter of the panel or a quick flick closes it, anything less springs back, and dragging the
// wrong way meets rubber-band resistance. Optional `snapPoints` (fractions of the viewport
// height) give a half-open and a full-open stop. Long content scrolls inside DrawerBody. `side`
// is bottom (default) or right. Wrap the page in DrawerWrapper and pass `scaleBackground` to
// push it back slightly while a drawer is open. Under reduced motion: no scaling or sliding,
// just a quick fade. Parts: Drawer, DrawerTrigger, DrawerPortal, DrawerOverlay, DrawerContent,
// DrawerHeader, DrawerTitle, DrawerDescription, DrawerBody, DrawerFooter, DrawerClose (and the
// DrawerWrapper for the page).
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { animate, AnimatePresence, motion, useMotionValue, useTransform, type MotionValue } from "motion/react";
import { cn, DUR, EASE, useControllableState, useReducedMotion } from "./_shared";

export type DrawerSide = "bottom" | "right";

type DrawerContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  side: DrawerSide;
  modal: boolean;
  snapPoints?: number[];
  activeSnapPoint: number | null;
  setActiveSnapPoint: (snap: number | null) => void;
  /** 0 when fully open, 1 when dragged all the way out: drives the backdrop and page scale. */
  progress: MotionValue<number>;
  dismissible: boolean;
};
const DrawerContext = createContext<DrawerContextValue | null>(null);
function useDrawer() {
  const ctx = useContext(DrawerContext);
  if (!ctx) throw new Error("Drawer parts must be used inside <Drawer>");
  return ctx;
}

// ---------------------------------------------------------------- page scale

type WrapperContextValue = { register: (id: string, open: boolean) => void };
const WrapperContext = createContext<WrapperContextValue | null>(null);

/**
 * Wrap the page (or a preview of one) in this. While a Drawer with `scaleBackground` is open the
 * wrapper scales back and rounds its corners, the way iOS sheets push the page behind them.
 */
export function DrawerWrapper({ className, style, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  const [openIds, setOpenIds] = useState<string[]>([]);
  const reduced = useReducedMotion();
  const register = useCallback((id: string, open: boolean) => {
    setOpenIds((ids) => (open ? (ids.includes(id) ? ids : [...ids, id]) : ids.filter((x) => x !== id)));
  }, []);
  const active = openIds.length > 0 && !reduced;
  const value = useMemo(() => ({ register }), [register]);
  return (
    <WrapperContext.Provider value={value}>
      <div
        data-slot="drawer-wrapper"
        data-scaled={active || undefined}
        className={cn("origin-top transition-[transform,border-radius] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)]", active && "overflow-hidden rounded-2xl", className)}
        style={{ ...style, transform: active ? "scale(0.94) translateY(0.5rem)" : undefined }}
        {...props}
      >
        {children}
      </div>
    </WrapperContext.Provider>
  );
}

// ---------------------------------------------------------------- root

export interface DrawerProps {
  children?: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Traps focus and blocks the page behind (default). */
  modal?: boolean;
  side?: DrawerSide;
  /** Stops at these fractions of the viewport height (e.g. [0.4, 0.9]); bottom drawers only. */
  snapPoints?: number[];
  activeSnapPoint?: number | null;
  setActiveSnapPoint?: (snap: number | null) => void;
  /** Scale the surrounding DrawerWrapper back while open. Off by default. */
  scaleBackground?: boolean;
  /** Allow closing by drag, Esc and outside clicks (default true). */
  dismissible?: boolean;
}

let drawerCount = 0;

export function Drawer({
  children,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  modal = true,
  side = "bottom",
  snapPoints,
  activeSnapPoint: snapProp,
  setActiveSnapPoint: onSnapChange,
  scaleBackground = false,
  dismissible = true,
}: DrawerProps) {
  const [open, setOpen] = useControllableState({ value: openProp, defaultValue: defaultOpen, onChange: onOpenChange });
  const snaps = side === "bottom" && snapPoints?.length ? [...snapPoints].sort((a, b) => a - b) : undefined;
  const [activeSnapPoint, setActiveSnapPoint] = useControllableState<number | null>({
    value: snapProp,
    defaultValue: snaps ? snaps[0]! : null,
    onChange: onSnapChange,
  });
  const progress = useMotionValue(0);

  // Reopen at the first stop.
  useEffect(() => {
    if (!open && snaps && snapProp === undefined) setActiveSnapPoint(snaps[0]!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const wrapper = useContext(WrapperContext);
  const [id] = useState(() => `drawer-${++drawerCount}`);
  useEffect(() => {
    if (!wrapper || !scaleBackground) return;
    wrapper.register(id, open);
    return () => wrapper.register(id, false);
  }, [wrapper, scaleBackground, open, id]);

  const ctx = useMemo<DrawerContextValue>(
    () => ({ open, setOpen, side, modal, snapPoints: snaps, activeSnapPoint, setActiveSnapPoint, progress, dismissible }),
    // snaps is derived from snapPoints; stringify keeps the memo stable across renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, setOpen, side, modal, JSON.stringify(snaps), activeSnapPoint, setActiveSnapPoint, progress, dismissible],
  );

  return (
    <DrawerContext.Provider value={ctx}>
      <DialogPrimitive.Root open={open} onOpenChange={(next) => (next || dismissible) && setOpen(next)} modal={modal}>
        {children}
      </DialogPrimitive.Root>
    </DrawerContext.Provider>
  );
}

export function DrawerTrigger(props: ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="drawer-trigger" data-sound="open" {...props} />;
}

export function DrawerClose(props: ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="drawer-close" data-sound="close" {...props} />;
}

export function DrawerPortal(props: ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="drawer-portal" {...props} />;
}

export function DrawerOverlay({ className, ...props }: ComponentProps<typeof DialogPrimitive.Overlay>) {
  const { progress, modal } = useDrawer();
  const reduced = useReducedMotion();
  const opacity = useTransform(progress, [0, 1], [1, 0]);
  if (!modal) return null;
  return (
    <DialogPrimitive.Overlay forceMount asChild {...props}>
      <motion.div
        data-slot="drawer-overlay"
        className={cn("fixed inset-0 z-50", className)}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reduced ? DUR.fast : DUR.slow, ease: EASE }}
      >
        {/* Fades further as the panel is dragged away. */}
        <motion.div className="size-full bg-overlay" style={{ opacity }} />
      </motion.div>
    </DialogPrimitive.Overlay>
  );
}

// ---------------------------------------------------------------- content and drag

const CLOSE_FRACTION = 0.25; // release past this share of the panel closes it
const FLICK_VELOCITY = 0.5; // px per ms toward the edge closes it (or skips a snap point)
const START_SLOP = 4; // px of travel before a press becomes a drag (taps still click)

/** Pull beyond a limit gets heavier the further you go: the distance actually travelled. */
function rubberBand(distance: number) {
  return 18 * Math.log1p(Math.max(distance, 0) / 18);
}

export interface DrawerContentProps extends ComponentProps<typeof DialogPrimitive.Content> {
  /** The grab handle on bottom drawers (on by default). */
  showHandle?: boolean;
}

export function DrawerContent({ className, children, showHandle = true, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, style, ...props }: DrawerContentProps) {
  const { open, setOpen, side, snapPoints, activeSnapPoint, setActiveSnapPoint, progress, dismissible } = useDrawer();
  const reduced = useReducedMotion();
  const horizontal = side === "right";
  const panelRef = useRef<HTMLDivElement>(null);

  // `offset` is how far the panel sits from fully open, in px toward its edge.
  const offset = useMotionValue(0);
  const [viewport, setViewport] = useState(() => (typeof window === "undefined" ? 800 : window.innerHeight));
  useLayoutEffect(() => {
    const onResize = () => setViewport(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const maxSnap = snapPoints ? snapPoints[snapPoints.length - 1]! : 1;
  const restFor = useCallback((snap: number | null) => (snapPoints && snap != null ? (maxSnap - snap) * viewport : 0), [snapPoints, maxSnap, viewport]);

  const size = () => {
    const el = panelRef.current;
    if (!el) return 1;
    return horizontal ? el.offsetWidth : el.offsetHeight;
  };
  const syncProgress = (v: number) => progress.set(Math.min(Math.max(v / size(), 0), 1));
  useEffect(() => offset.on("change", syncProgress), []); // eslint-disable-line react-hooks/exhaustive-deps

  const settle = (to: number) => {
    if (reduced) {
      offset.set(to);
      return;
    }
    animate(offset, to, { type: "spring", stiffness: 420, damping: 42, mass: 0.8 });
  };

  // Opening starts at the active stop; later stop changes (or a resize) animate to it.
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (open && !wasOpen.current) offset.set(restFor(activeSnapPoint));
    else if (open) settle(restFor(activeSnapPoint));
    wasOpen.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeSnapPoint, viewport]);

  const drag = useRef<{ id: number; start: number; base: number; dragging: boolean; samples: { t: number; p: number }[] } | null>(null);

  const canDragFrom = (target: EventTarget | null, pointerType: string) => {
    const el = target as HTMLElement | null;
    if (!el || !panelRef.current) return false;
    if (el.closest("input, textarea, select, [contenteditable='true'], [data-drawer-no-drag]")) return false;
    // Inside a scrolled list the gesture scrolls it instead; on touch, any scrollable list owns
    // its gestures (the browser pans it natively), so drag from the handle or header there.
    for (let n: HTMLElement | null = el; n && n !== panelRef.current; n = n.parentElement) {
      if (horizontal ? n.scrollLeft > 0 : n.scrollTop > 0) return false;
      if (pointerType === "touch" && n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return false;
    }
    return true;
  };

  const handleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    onPointerDown?.(e);
    if (e.defaultPrevented || e.button !== 0 || !canDragFrom(e.target, e.pointerType)) return;
    const p = horizontal ? e.clientX : e.clientY;
    drag.current = { id: e.pointerId, start: p, base: offset.get(), dragging: false, samples: [{ t: e.timeStamp, p }] };
  };

  const handleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    onPointerMove?.(e);
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const p = horizontal ? e.clientX : e.clientY;
    const delta = p - d.start;
    if (!d.dragging) {
      if (Math.abs(delta) < START_SLOP) return;
      d.dragging = true;
      offset.stop();
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    d.samples.push({ t: e.timeStamp, p });
    if (d.samples.length > 6) d.samples.shift();
    let next = d.base + delta;
    // Resistance past fully open (offset 0) and, when it can't be dismissed, past the lowest stop.
    if (next < 0) next = -rubberBand(-next);
    if (!dismissible) {
      const lowest = restFor(snapPoints ? snapPoints[0]! : maxSnap);
      if (next > lowest) next = lowest + rubberBand(next - lowest);
    }
    offset.set(next);
  };

  const handleUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    onPointerUp?.(e);
    const d = drag.current;
    drag.current = null;
    if (!d || !d.dragging || d.id !== e.pointerId) return;
    const first = d.samples[0]!;
    const last = d.samples[d.samples.length - 1]!;
    const velocity = (last.p - first.p) / Math.max(last.t - first.t, 1); // px/ms, + is toward the edge
    const pos = offset.get();

    if (snapPoints) {
      const stops = snapPoints.map((s) => ({ s, at: restFor(s) }));
      const lowest = stops[0]!;
      // Past the lowest stop by a quarter of its height, or flicked down from it: close.
      const lowestHeight = lowest.s * viewport;
      if (dismissible && (pos > lowest.at + lowestHeight * CLOSE_FRACTION || (velocity > FLICK_VELOCITY && pos > lowest.at - 8))) {
        setOpen(false);
        return;
      }
      // A flick moves one stop in its direction; otherwise land on the nearest stop.
      const projected = pos + velocity * 160;
      let target = stops.reduce((best, s) => (Math.abs(s.at - projected) < Math.abs(best.at - projected) ? s : best), stops[0]!);
      if (Math.abs(velocity) > FLICK_VELOCITY) {
        const current = stops.findIndex((s) => s.s === activeSnapPoint);
        const i = Math.min(Math.max(current + (velocity < 0 ? 1 : -1), 0), stops.length - 1);
        target = stops[i]!;
      }
      if (target.s === activeSnapPoint) settle(target.at);
      else setActiveSnapPoint(target.s);
      return;
    }

    if (dismissible && (pos > size() * CLOSE_FRACTION || velocity > FLICK_VELOCITY)) setOpen(false);
    else settle(0);
  };

  const handleCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    onPointerCancel?.(e);
    if (drag.current?.dragging) settle(restFor(activeSnapPoint));
    drag.current = null;
  };

  const sizeStyle = snapPoints && !horizontal ? { height: `${maxSnap * 100}dvh` } : undefined;

  const hidden = horizontal ? { x: "calc(100% + 1rem)" } : { y: "100%" };
  const shown = horizontal ? { x: 0 } : { y: 0 };

  return (
    <AnimatePresence>
      {open && (
        <DrawerPortal forceMount>
          <DrawerOverlay />
          <DialogPrimitive.Content forceMount asChild {...props}>
            {/* Outer shell: enters and leaves. Inner panel: follows the drag. */}
            <motion.div
              data-slot="drawer-content"
              data-side={side}
              className={cn(
                "fixed z-50 outline-none",
                horizontal ? "inset-y-2 right-2 w-[calc(100%-1rem)] sm:max-w-sm" : "inset-x-0 bottom-0",
              )}
              initial={reduced ? { opacity: 0 } : hidden}
              animate={reduced ? { opacity: 1 } : shown}
              exit={reduced ? { opacity: 0 } : hidden}
              transition={{ duration: reduced ? DUR.fast : DUR.slow, ease: EASE }}
            >
              <motion.div
                ref={panelRef}
                data-slot="drawer-panel"
                className={cn(
                  "flex touch-none flex-col overflow-hidden bg-popover text-popover-foreground shadow-flyout select-none",
                  horizontal ? "h-full rounded-2xl" : "max-h-[calc(100dvh-2.5rem)] rounded-t-2xl pb-[env(safe-area-inset-bottom)]",
                  className,
                )}
                style={{ ...style, ...sizeStyle, [horizontal ? "x" : "y"]: offset }}
                onPointerDown={handleDown}
                onPointerMove={handleMove}
                onPointerUp={handleUp}
                onPointerCancel={handleCancel}
              >
                {showHandle && !horizontal && (
                  <div data-slot="drawer-handle" className="flex shrink-0 cursor-grab justify-center pt-2.5 pb-1 active:cursor-grabbing" aria-hidden>
                    <span className="h-1 w-10 rounded-full bg-strong" />
                  </div>
                )}
                {children}
              </motion.div>
            </motion.div>
          </DialogPrimitive.Content>
        </DrawerPortal>
      )}
    </AnimatePresence>
  );
}

/** Bottom drawers span the screen; their content sits in a readable centred column. */
const COLUMN = "mx-auto w-full max-w-xl";
const useColumn = () => (useContext(DrawerContext)?.side === "right" ? "" : COLUMN);

export function DrawerHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const column = useColumn();
  return <div data-slot="drawer-header" className={cn("flex shrink-0 flex-col gap-1 px-5 pt-3 pb-2 text-center sm:text-left", column, className)} {...props} />;
}

export function DrawerTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title data-slot="drawer-title" className={cn("text-base leading-snug font-medium text-foreground", className)} {...props} />;
}

export function DrawerDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description data-slot="drawer-description" className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

/** The middle; long content scrolls here (and scrolling wins over dragging once scrolled). */
export function DrawerBody({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  const column = useColumn();
  // Only a body that actually overflows hands touch panning to the browser; a short one stays
  // draggable like the rest of the panel.
  const ref = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setScrollable(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    for (const child of Array.from(el.children)) ro.observe(child);
    return () => ro.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      data-slot="drawer-body"
      data-scrollable={scrollable || undefined}
      className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-2 select-text", scrollable ? "touch-pan-y" : "touch-none", className)}
      {...props}
    >
      <div className={column}>{children}</div>
    </div>
  );
}

export function DrawerFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const column = useColumn();
  return <div data-slot="drawer-footer" className={cn("mt-auto flex shrink-0 flex-col gap-2 px-5 pt-2 pb-5", column, className)} {...props} />;
}
