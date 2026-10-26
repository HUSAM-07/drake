// Toast (Kobra): stacked status notifications. Our own store (not sonner): `toast(message, opts)`,
// `toast.success / error / warning / info / loading`, `toast.promise(p, { loading, success, error })`
// and `toast.dismiss(id?)`; each takes a description, an action button, a duration and an optional
// lifetime bar. <Toaster position> draws them at one of six corners: three visible at once,
// collapsed into a stack with the older ones scaled and peeking behind, fanned out while hovered or
// focused. Timers pause while the stack is open or the tab is hidden; a toast can be swiped away
// (pointer drag) or closed with its button or Esc. The list is an aria-live region. Single-line
// toasts are pills; with a description they open into a card.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion, type PanInfo } from "motion/react";
import { AlertTriangle, CheckCircle2, InfoIcon, WarningCircle, X } from "@/components/icons-kobra";
import { cn, DUR, EASE, morphSpring, useReducedMotion } from "./_shared";
import { Button } from "./button";
import { Spinner } from "./spinner";
import { useSound } from "./sound";
import "./styles/toast.css";

/* ------------------------------------------------------------------ store */

export type ToastType = "default" | "success" | "error" | "warning" | "info" | "loading";
export type ToastPosition = "top-start" | "top-center" | "top-end" | "bottom-start" | "bottom-center" | "bottom-end";
export const TOAST_POSITIONS: ToastPosition[] = ["top-start", "top-center", "top-end", "bottom-start", "bottom-center", "bottom-end"];

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  /** Pass an existing id to update that toast in place. */
  id?: string;
  description?: ReactNode;
  action?: ToastAction;
  /** Milliseconds before it leaves; Infinity keeps it. Defaults: 4s, 6s with an action, ∞ while loading. */
  duration?: number;
  /** Draw the remaining lifetime as a bar along the bottom. */
  progress?: boolean;
  /** Show the close button and allow swiping (default true). */
  dismissible?: boolean;
}

export interface ToastData extends ToastOptions {
  id: string;
  type: ToastType;
  message: ReactNode;
  /** Bumped on every update, so the timer restarts. */
  version: number;
}

const MAX = 8;
let store: ToastData[] = [];
const listeners = new Set<() => void>();
let seq = 0;

function emit(next: ToastData[]) {
  store = next;
  for (const l of listeners) l();
}

function push(type: ToastType, message: ReactNode, opts: ToastOptions = {}) {
  const id = opts.id ?? `toast-${++seq}`;
  const existing = store.find((t) => t.id === id);
  const data: ToastData = { ...opts, id, type, message, version: (existing?.version ?? 0) + 1 };
  emit(existing ? store.map((t) => (t.id === id ? data : t)) : [data, ...store].slice(0, MAX));
  return id;
}

function dismiss(id?: string) {
  emit(id ? store.filter((t) => t.id !== id) : []);
}

type Content<T> = ReactNode | ((value: T) => ReactNode);
const resolve = <T,>(c: Content<T>, v: T) => (typeof c === "function" ? (c as (v: T) => ReactNode)(v) : c);

/** Show a toast; returns its id. */
export const toast = Object.assign((message: ReactNode, opts?: ToastOptions) => push("default", message, opts), {
  success: (message: ReactNode, opts?: ToastOptions) => push("success", message, opts),
  error: (message: ReactNode, opts?: ToastOptions) => push("error", message, opts),
  warning: (message: ReactNode, opts?: ToastOptions) => push("warning", message, opts),
  info: (message: ReactNode, opts?: ToastOptions) => push("info", message, opts),
  loading: (message: ReactNode, opts?: ToastOptions) => push("loading", message, opts),
  /** One toast that follows a promise: loading, then success or error, in place. */
  promise<T>(promise: Promise<T>, msgs: { loading: ReactNode; success: Content<T>; error: Content<unknown> }, opts?: ToastOptions) {
    const id = push("loading", msgs.loading, opts);
    promise.then(
      (v) => push("success", resolve(msgs.success, v), { ...opts, id }),
      (e) => push("error", resolve(msgs.error, e), { ...opts, id }),
    );
    return promise;
  },
  dismiss,
});

function useToasts() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => store,
    () => store,
  );
}

function useDocumentHidden() {
  return useSyncExternalStore(
    (l) => {
      document.addEventListener("visibilitychange", l);
      return () => document.removeEventListener("visibilitychange", l);
    },
    () => document.hidden,
    () => false,
  );
}

/* ------------------------------------------------------------------ toaster */

const GAP = 8;
const PEEK = 10;
const SHRINK = 0.05;
const DEPTH = 3;
const SWIPE = 60;

const GLYPH: Record<Exclude<ToastType, "default" | "loading">, { Icon: typeof InfoIcon; tone: string }> = {
  success: { Icon: CheckCircle2, tone: "text-success" },
  error: { Icon: WarningCircle, tone: "text-destructive" },
  warning: { Icon: AlertTriangle, tone: "text-warning" },
  info: { Icon: InfoIcon, tone: "text-info" },
};

const CUE = { default: "notification", success: "success", error: "error", warning: "warning", info: "notification", loading: "notification" } as const;

function lifetime(t: ToastData) {
  if (t.duration !== undefined) return t.duration;
  if (t.type === "loading") return Infinity;
  return t.action ? 6000 : 4000;
}

export interface ToasterProps {
  position?: ToastPosition;
  /** How many show in the collapsed stack. */
  visibleToasts?: number;
  className?: string;
}

export function Toaster({ position = "top-center", visibleToasts = DEPTH, className }: ToasterProps) {
  const toasts = useToasts();
  const hidden = useDocumentHidden();
  const reduced = useReducedMotion();
  const play = useSound();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const swiped = useRef(new Map<string, number>());
  const listRef = useRef<HTMLOListElement>(null);

  const [side, align] = position.split("-") as ["top" | "bottom", "start" | "center" | "end"];
  const fall = side === "top" ? 1 : -1;
  const expanded = (hovered || focused) && toasts.length > 0;
  const paused = expanded || hidden;

  // A cue for each toast that arrives (or changes type, like a promise settling).
  const heard = useRef(new Map<string, ToastType>());
  useEffect(() => {
    for (const t of toasts) {
      if (heard.current.get(t.id) !== t.type) {
        heard.current.set(t.id, t.type);
        play(CUE[t.type]);
      }
    }
    for (const id of heard.current.keys()) if (!toasts.some((t) => t.id === id)) heard.current.delete(id);
  }, [toasts, play]);

  // A tap opens the stack on touch screens; a tap anywhere else closes it again.
  useEffect(() => {
    if (!hovered) return;
    const away = (e: PointerEvent) => {
      if (!listRef.current?.contains(e.target as Node)) setHovered(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [hovered]);

  // Nothing left to hover: collapse.
  useEffect(() => {
    if (toasts.length === 0) {
      setHovered(false);
      setFocused(false);
    }
  }, [toasts.length]);

  const onHeight = useCallback((id: string, h: number) => setHeights((cur) => (cur[id] === h ? cur : { ...cur, [id]: h })), []);

  const front = toasts[0] ? (heights[toasts[0].id] ?? 40) : 0;
  let offset = 0;
  const slots = toasts.map((t, i) => {
    const own = heights[t.id] ?? 40;
    const slot = expanded
      ? { y: offset, scale: 1, opacity: 1, height: own }
      : { y: Math.min(i, visibleToasts - 1) * PEEK, scale: 1 - Math.min(i, visibleToasts - 1) * SHRINK, opacity: i < visibleToasts ? 1 : 0, height: i === 0 ? own : front };
    offset += own + GAP;
    return slot;
  });
  const total = expanded ? Math.max(0, offset - GAP) : front + Math.min(toasts.length - 1, visibleToasts - 1) * PEEK;

  return (
    <section
      aria-label="Notifications"
      data-slot="toaster"
      data-position={position}
      className={cn(
        "pointer-events-none fixed z-[100] flex w-auto max-sm:inset-x-4 sm:w-[360px]",
        side === "top" ? "top-4" : "bottom-4",
        align === "start" ? "sm:left-4" : align === "end" ? "sm:right-4" : "sm:left-1/2 sm:-translate-x-1/2",
        className,
      )}
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ol
        ref={listRef}
        aria-live="polite"
        aria-relevant="additions text"
        className="pointer-events-auto relative w-full"
        style={{ height: total }}
        onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setHovered(false)}
        onPointerDown={() => setHovered(true)}
        onFocus={() => setFocused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocused(false);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          const li = (e.target as Element).closest<HTMLElement>("[data-toast-id]");
          if (li) dismiss(li.dataset.toastId);
        }}
      >
        <AnimatePresence initial={false} custom={swiped.current}>
          {toasts.map((t, i) => (
            <ToastItem
              key={t.id}
              toast={t}
              index={i}
              side={side}
              fall={fall}
              slot={slots[i]!}
              behind={!expanded && i > 0}
              hiddenInStack={!expanded && i >= visibleToasts}
              paused={paused}
              reduced={!!reduced}
              onHeight={onHeight}
              onSwipe={(dir) => {
                swiped.current.set(t.id, dir);
                dismiss(t.id);
              }}
            />
          ))}
        </AnimatePresence>
      </ol>
    </section>
  );
}

function ToastItem({
  toast: t,
  index,
  side,
  fall,
  slot,
  behind,
  hiddenInStack,
  paused,
  reduced,
  onHeight,
  onSwipe,
}: {
  toast: ToastData;
  index: number;
  side: "top" | "bottom";
  fall: number;
  slot: { y: number; scale: number; opacity: number; height: number };
  behind: boolean;
  hiddenInStack: boolean;
  paused: boolean;
  reduced: boolean;
  onHeight: (id: string, h: number) => void;
  onSwipe: (dir: number) => void;
}) {
  const inner = useRef<HTMLDivElement>(null);
  const life = lifetime(t);
  const dismissible = t.dismissible !== false;

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    onHeight(t.id, el.offsetHeight);
    const ro = new ResizeObserver(() => onHeight(t.id, el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [t.id, onHeight]);

  const glyph =
    t.type === "loading" ? (
      <Spinner size={16} label="Working" className="text-running" />
    ) : t.type !== "default" ? (
      (() => {
        const { Icon, tone } = GLYPH[t.type];
        return <Icon weight="fill" className={cn("size-[18px]", tone)} />;
      })()
    ) : null;

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) > SWIPE || Math.abs(info.velocity.x) > 500) onSwipe(Math.sign(info.offset.x || info.velocity.x));
  };

  return (
    <motion.li
      data-slot="toast"
      data-toast-id={t.id}
      data-type={t.type}
      data-behind={behind || undefined}
      role={t.type === "error" ? "alert" : "status"}
      aria-hidden={hiddenInStack || undefined}
      tabIndex={hiddenInStack ? -1 : 0}
      custom={fall}
      initial={reduced ? { opacity: 0, y: slot.y * fall } : { opacity: 0, y: (slot.y - 12) * fall, scale: slot.scale * 0.97 }}
      animate={{ opacity: slot.opacity, y: slot.y * fall, scale: slot.scale, height: slot.height }}
      exit={reduced ? { opacity: 0, transition: { duration: DUR.fast } } : "leave"}
      variants={{
        leave: (dirs: Map<string, number> | number) => {
          const dir = dirs instanceof Map ? dirs.get(t.id) : undefined;
          return dir
            ? { opacity: 0, x: dir * 360, transition: { duration: DUR.base, ease: EASE } }
            : { opacity: 0, y: (slot.y - 12) * fall, scale: slot.scale * 0.95, transition: { duration: DUR.fast, ease: EASE } };
        },
      }}
      transition={reduced ? { duration: 0 } : morphSpring}
      drag={dismissible && !behind ? "x" : false}
      dragSnapToOrigin
      dragElastic={0.5}
      dragMomentum={false}
      onDragEnd={onDragEnd}
      style={{ zIndex: 100 - index, transformOrigin: side === "top" ? "50% 0%" : "50% 100%" }}
      className={cn(
        "group/toast absolute inset-x-0 overflow-hidden rounded-[20px] bg-popover text-popover-foreground shadow-flyout outline-none focus-visible:ring-3 focus-visible:ring-ring/25",
        side === "top" ? "top-0" : "bottom-0",
        behind ? "pointer-events-none" : "touch-pan-y",
        dismissible && !behind && "cursor-grab active:cursor-grabbing",
      )}
    >
      <motion.div
        ref={inner}
        animate={{ opacity: behind ? 0 : 1 }}
        transition={{ duration: DUR.fast }}
        className={cn("flex min-h-10 items-start gap-2.5 py-2.5 pe-2 ps-4 text-sm", glyph && "ps-3")}
      >
        {glyph && <span className="mt-px flex size-[18px] shrink-0 items-center justify-center">{glyph}</span>}
        <div className="min-w-0 flex-1 self-center">
          <div className={cn("break-words leading-5", t.description ? "font-medium" : "text-foreground")}>{t.message}</div>
          {t.description && <div className="mt-0.5 break-words text-[13px] leading-[18px] text-muted-foreground">{t.description}</div>}
        </div>
        {t.action && (
          <Button
            size="xs"
            className="-my-0.5 h-7 self-center px-3 text-[13px]"
            onClick={() => {
              t.action!.onClick();
              dismiss(t.id);
            }}
            onPointerDownCapture={(e) => e.stopPropagation()}
          >
            {t.action.label}
          </Button>
        )}
        {dismissible && (
          <button
            type="button"
            aria-label="Dismiss notification"
            data-sound="close"
            onClick={() => dismiss(t.id)}
            onPointerDownCapture={(e) => e.stopPropagation()}
            className="flex size-6 shrink-0 items-center justify-center self-center rounded-full text-muted-foreground opacity-0 transition-opacity duration-150 outline-none group-hover/toast:opacity-100 group-focus-within/toast:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/30 [@media(hover:none)]:opacity-100"
          >
            <X weight="bold" className="size-3" />
          </button>
        )}
      </motion.div>
      {Number.isFinite(life) && (
        <span
          key={`${t.id}-${t.version}`}
          aria-hidden
          data-paused={paused || undefined}
          onAnimationEnd={() => dismiss(t.id)}
          className={cn("k-toast-life absolute inset-x-0 bottom-0 h-0.5", t.progress && !behind ? "bg-foreground/25" : "opacity-0")}
          style={{ animationDuration: `${life}ms` }}
        />
      )}
    </motion.li>
  );
}
