// Carousel (Kobra): a horizontally navigable collection, in two styles. `arc` fans the cards on a
// wheel: the centre card upright and full size, its neighbours tilted, smaller and fading, with the
// centre card's title, place and an Explore link underneath. `frame` shows one framed photo at a
// time with its caption over it and a dot pager. Five parts: Carousel, CarouselContent,
// CarouselItem (title / description / href describe the slide; children are its picture),
// CarouselPrevious and CarouselNext. Both styles loop, follow a drag or swipe, answer the arrow
// keys when focused, and announce the current slide. Under reduced motion slides swap without
// travelling.
import {
  Children,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, CaretLeft, ChevronRight, MapPin } from "@/components/icons-kobra";
import { cn, DUR, EASE, morphSpring, useReducedMotion } from "./_shared";
import { Button, type ButtonProps } from "./button";
import "./styles/media.css";

export type CarouselStyle = "arc" | "frame";

interface CarouselCtx {
  style: CarouselStyle;
  pos: number;
  count: number;
  setCount: (n: number) => void;
  go: (delta: number) => void;
  /** Where the frame style seats its arrows (inside the photo, around the dots). */
  slots: { prev: HTMLElement | null; next: HTMLElement | null };
  setSlot: (which: "prev" | "next", el: HTMLElement | null) => void;
}

const Ctx = createContext<CarouselCtx | null>(null);
function useCarousel() {
  const c = useContext(Ctx);
  if (!c) throw new Error("Carousel parts must sit inside <Carousel>");
  return c;
}

const mod = (n: number, m: number) => ((n % m) + m) % m;
const deg = (v: unknown) => (typeof v === "number" ? `${v}deg` : String(v ?? "0deg"));

export interface CarouselProps extends Omit<HTMLAttributes<HTMLDivElement>, "style"> {
  /** arc: cards fanned on a wheel; frame: one framed photo at a time. */
  style?: CarouselStyle;
  /** Starting slide. */
  defaultIndex?: number;
  onIndexChange?: (index: number) => void;
}

export function Carousel({ style = "arc", defaultIndex = 0, onIndexChange, className, children, onKeyDown, ...props }: CarouselProps) {
  const [pos, setPos] = useState(defaultIndex);
  const [count, setCount] = useState(0);
  const changed = useRef(onIndexChange);
  changed.current = onIndexChange;
  const go = useCallback((delta: number) => setPos((p) => p + delta), []);
  const [slots, setSlots] = useState<{ prev: HTMLElement | null; next: HTMLElement | null }>({ prev: null, next: null });
  const setSlot = useCallback((which: "prev" | "next", el: HTMLElement | null) => setSlots((s) => (s[which] === el ? s : { ...s, [which]: el })), []);
  useEffect(() => {
    if (count) changed.current?.(mod(pos, count));
  }, [pos, count]);

  return (
    <Ctx.Provider value={{ style, pos, count, setCount, go, slots, setSlot }}>
      <div
        role="region"
        aria-roledescription="carousel"
        tabIndex={0}
        data-slot="carousel"
        data-style={style}
        onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
          onKeyDown?.(e);
          if (e.defaultPrevented || (e.target as Element).closest("input,textarea,select,[contenteditable=true]")) return;
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            go(-1);
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            go(1);
          }
        }}
        className={cn(
          "relative grid w-full items-center gap-x-3 rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/25",
          style === "arc" ? "max-w-[52rem] grid-cols-[auto_minmax(0,1fr)_auto]" : "max-w-md grid-cols-[1fr_auto_1fr]",
          className,
        )}
        style={{ gridTemplateAreas: '"wheel wheel wheel" "prev caption next"' }}
        {...props}
      >
        {children}
      </div>
    </Ctx.Provider>
  );
}

export interface CarouselItemProps extends HTMLAttributes<HTMLDivElement> {
  title?: string;
  /** A place, a date, a line of context. */
  description?: string;
  /** Where Explore goes (arc). */
  href?: string;
  children?: ReactNode;
}

type ItemData = CarouselItemProps;

/** One slide. Its props describe it; CarouselContent decides how it's drawn. */
export function CarouselItem({ className, children, title: _t, description: _d, href: _h, ...props }: CarouselItemProps) {
  return (
    <div data-slot="carousel-item" className={cn("size-full [&_img]:pointer-events-none [&_img]:size-full [&_img]:object-cover [&_img]:select-none", className)} {...props}>
      {children}
    </div>
  );
}

/** Drag-to-step: follows the pointer, then settles on the nearest slide. */
function useSwipe(go: (d: number) => void, stepWidth: number) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const moved = useRef(false);
  const [dx, setDx] = useState(0);
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    moved.current = false;
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const x = e.clientX - s.x;
    if (!moved.current && Math.abs(x) > 6 && Math.abs(x) > Math.abs(e.clientY - s.y)) {
      moved.current = true;
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    }
    if (moved.current) setDx(x);
  };
  const end = () => {
    const s = start.current;
    start.current = null;
    if (!s || !moved.current) return;
    const steps = Math.round(-dx / stepWidth) || (Math.abs(dx) > 30 ? -Math.sign(dx) : 0);
    setDx(0);
    if (steps) go(Math.max(-3, Math.min(3, steps)));
  };
  return { dx, dragging: dx !== 0, moved, handlers: { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end } };
}

const STEP = 18;
const SCALES = [1, 0.8, 0.62, 0.5];
const OPACITY = [1, 0.62, 0.24, 0];
function along(table: number[], d: number) {
  const a = Math.min(Math.abs(d), table.length - 1);
  const i = Math.floor(a);
  const f = a - i;
  return table[i]! + ((table[Math.min(i + 1, table.length - 1)] ?? table[i]!) - table[i]!) * f;
}

export function CarouselContent({ className, children }: { className?: string; children: ReactNode }) {
  const { style, pos, count, setCount, go, setSlot } = useCarousel();
  const setPrevSlot = useCallback((el: HTMLElement | null) => setSlot("prev", el), [setSlot]);
  const setNextSlot = useCallback((el: HTMLElement | null) => setSlot("next", el), [setSlot]);
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<ItemData>[];
  const n = items.length;
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);

  useLayoutEffect(() => setCount(n), [n, setCount]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const u = Math.max(0.72, Math.min(1.3, width / 520));
  const cardW = 140 * u;
  const swipe = useSwipe(go, style === "arc" ? cardW * 0.9 : Math.max(width, 1) * 0.5);

  if (n === 0) {
    return (
      <div data-slot="carousel-content" className="flex min-h-48 items-center justify-center rounded-xl bg-muted text-sm text-muted-foreground" style={{ gridArea: "wheel" }}>
        Nothing to show yet.
      </div>
    );
  }

  const active = mod(pos, n);
  const current = items[active]!.props;
  const live = (
    <span className="sr-only" aria-live="polite" aria-atomic>
      {current.title ? `${current.title}, ` : ""}slide {active + 1} of {count || n}
    </span>
  );

  if (style === "frame") {
    return (
      <div data-slot="carousel-content" style={{ gridArea: "wheel" }} className={cn("relative mx-auto w-full max-w-md overflow-hidden rounded-2xl bg-muted shadow-card", className)}>
        <div ref={box} className="relative aspect-square touch-pan-y select-none sm:aspect-[5/4]" {...swipe.handlers}>
          <AnimatePresence initial={false}>
            <motion.div
              key={pos}
              role="group"
              aria-roledescription="slide"
              aria-label={`${active + 1} of ${n}`}
              className="absolute inset-0"
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.04 }}
              animate={{ opacity: 1, scale: 1, x: swipe.dx * 0.35 }}
              exit={{ opacity: 0 }}
              transition={swipe.dragging ? { duration: 0 } : { duration: reduced ? DUR.fast : DUR.slow, ease: EASE }}
            >
              {items[active]}
            </motion.div>
          </AnimatePresence>
          <div className="k-scrim-t pointer-events-none absolute inset-x-0 top-0 h-1/3" />
          <div className="k-scrim-b pointer-events-none absolute inset-x-0 bottom-0 h-1/4" />
          <AnimatePresence initial={false} mode="wait">
            <motion.div key={active} className="pointer-events-none absolute inset-x-0 top-0 p-4 sm:p-5" initial={{ opacity: 0, y: reduced ? 0 : -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: DUR.base, ease: EASE }}>
              {current.title && (
                <p className="k-on-media truncate text-base font-medium sm:text-lg" title={current.title}>
                  {current.title}
                </p>
              )}
              {current.description && (
                <p className="k-on-media-muted mt-0.5 flex items-center gap-1 truncate text-[13px]">
                  <MapPin className="size-3.5 shrink-0" />
                  {current.description}
                </p>
              )}
            </motion.div>
          </AnimatePresence>
          <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-2">
            <span ref={setPrevSlot} className="contents" />
            <div data-slot="carousel-dots" role="group" aria-label="Choose a slide" className="k-media-glass flex h-8 items-center gap-0.5 rounded-full px-2">
              {items.map((it, i) => (
                <button
                  key={i}
                  type="button"
                  data-sound="select"
                  data-sound-index={i}
                  aria-label={`Slide ${i + 1}${it.props.title ? `: ${it.props.title}` : ""}`}
                  aria-current={i === active || undefined}
                  onClick={() => go(i - active)}
                  className="group/dot flex h-6 items-center justify-center rounded-full px-[3px] outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                >
                  <span className={cn("block h-1.5 rounded-full transition-[width,opacity] duration-250", i === active ? "w-5 opacity-100" : "w-1.5 opacity-45 group-hover/dot:opacity-80")} style={{ background: "var(--white)" }} />
                </button>
              ))}
            </div>
            <span ref={setNextSlot} className="contents" />
          </div>
          {live}
        </div>
      </div>
    );
  }

  // arc
  const K = n >= 5 ? 3 : Math.max(0, Math.floor((n - 1) / 2));
  const H = 176 * u;
  const R = 340 * u;
  const pivot = 462 * u;
  const drag = swipe.dx / (cardW * 0.9);
  const ks = Array.from({ length: K * 2 + 1 }, (_, i) => i - K);

  return (
    <>
      <div data-slot="carousel-content" ref={box} style={{ gridArea: "wheel", height: 268 * u }} className={cn("k-fade-x relative touch-pan-y overflow-hidden select-none", className)} {...swipe.handlers}>
        <AnimatePresence initial={false}>
          {ks.map((k) => {
            const p = pos + k;
            const d = k + drag;
            const i = mod(p, n);
            const it = items[i]!;
            const enter = k === 0 ? 0 : k + Math.sign(k);
            return (
              <motion.button
                key={p}
                type="button"
                tabIndex={-1}
                aria-hidden={k !== 0 || undefined}
                aria-label={it.props.title}
                data-sound="select"
                onClick={() => {
                  if (!swipe.moved.current && k !== 0) go(k);
                }}
                className="absolute cursor-pointer overflow-hidden rounded-2xl bg-muted shadow-card outline-none"
                style={{ width: cardW, height: H, left: `calc(50% - ${cardW / 2}px)`, top: pivot - H / 2, zIndex: 20 - Math.round(Math.abs(d)), pointerEvents: Math.abs(d) >= K - 0.5 && K > 0 ? "none" : undefined }}
                transformTemplate={(t) => `rotate(${deg(t.rotate)}) translateY(${-R}px) scale(${t.scale ?? 1})`}
                initial={reduced ? { opacity: 0, rotate: k * STEP, scale: along(SCALES, k) } : { opacity: 0, rotate: enter * STEP, scale: along(SCALES, enter) }}
                animate={{ rotate: d * STEP, scale: along(SCALES, d), opacity: along(OPACITY, d) }}
                exit={{ opacity: 0, transition: { duration: DUR.fast } }}
                transition={swipe.dragging || reduced ? { duration: reduced && !swipe.dragging ? DUR.fast : 0 } : morphSpring}
              >
                {it}
              </motion.button>
            );
          })}
        </AnimatePresence>
        {live}
      </div>
      <div data-slot="carousel-caption" className="flex min-w-0 flex-col items-center px-1 pt-2 text-center" style={{ gridArea: "caption" }}>
        <AnimatePresence initial={false} mode="wait">
          <motion.div key={active} className="flex w-full min-w-0 flex-col items-center" initial={{ opacity: 0, y: reduced ? 0 : 4, filter: reduced ? "none" : "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, filter: reduced ? "none" : "blur(4px)" }} transition={{ duration: DUR.fast, ease: EASE }}>
            {current.title && (
              <p className="w-full truncate text-xl font-medium tracking-tight sm:text-display-md" title={current.title}>
                {current.title}
              </p>
            )}
            {current.description && (
              <p className="mt-1 flex max-w-full items-center gap-1 text-[13px] text-muted-foreground sm:text-sm">
                <MapPin className="size-4 shrink-0" />
                <span className="truncate">{current.description}</span>
              </p>
            )}
          </motion.div>
        </AnimatePresence>
        {current.href && (
          <Button size="sm" className="mt-4" render={<a href={current.href} />}>
            Explore
            <ArrowUpRight weight="bold" className="size-3.5" />
          </Button>
        )}
      </div>
    </>
  );
}

function Arrow({ step, className, variant, size, ...props }: ButtonProps & { step: -1 | 1 }) {
  const { style, go, slots } = useCarousel();
  const Icon = step < 0 ? CaretLeft : ChevronRight;
  const frame = style === "frame";
  const target = frame ? (step < 0 ? slots.prev : slots.next) : null;
  if (frame && !target) return null;
  const button = (
    <Button
      data-slot={step < 0 ? "carousel-previous" : "carousel-next"}
      variant={variant ?? (frame ? "ghost" : "secondary")}
      size={size ?? (frame ? "icon-sm" : "icon")}
      aria-label={step < 0 ? "Previous slide" : "Next slide"}
      onClick={() => go(step)}
      className={cn("touch-manipulation", frame && "k-media-glass k-on-media k-media-hover hover:bg-transparent", className)}
      style={frame ? undefined : { gridArea: step < 0 ? "prev" : "next" }}
      {...props}
    >
      <Icon weight="bold" className="size-4" />
    </Button>
  );
  return target ? createPortal(button, target) : button;
}

export function CarouselPrevious(props: ButtonProps) {
  return <Arrow step={-1} {...props} />;
}

export function CarouselNext(props: ButtonProps) {
  return <Arrow step={1} {...props} />;
}
