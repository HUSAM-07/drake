// Lightbox (Kobra): photos in justified rows that open with a ripple zoom. Two parts:
// - Lightbox, the gallery: rows are computed from each photo's aspect ratio to fill the
//   container's width at about `rowHeight` (at least `minPerRow` per row; the last row keeps its
//   natural height instead of stretching), re-flowed with a ResizeObserver. Credits show on hover,
//   on keyboard focus and always on touch screens.
// - LightboxViewer, the Radix Dialog it opens: the photo grows out of its thumbnail while the
//   backdrop spreads from the same spot as a circular ripple and the neighbouring tiles dip in a
//   wave; closing flies the photo back to its tile. Prev/next buttons, ←/→ (Home/End), swipe on
//   touch, Esc or a click on the backdrop to close, a caption with the credit, a "3 / 20" counter,
//   and the neighbours preloaded. With rippleZoom={false} or reduced motion it is a plain fade.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type HTMLAttributes, type PointerEvent as ReactPointerEvent } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { AnimatePresence, animate as animateElement, motion } from "motion/react";
import { CaretLeft, ChevronRight, ImageIcon, X } from "@/components/icons-kobra";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";

export interface LightboxImage {
  src: string;
  srcSet?: string;
  /** Intrinsic size, for the aspect ratio (and the largest the viewer will draw it). */
  width: number;
  height: number;
  alt: string;
  /** Who took it: a name, or a name and a link. */
  credit?: string | { name: string; href?: string };
}

type Rect = { left: number; top: number; width: number; height: number };

// ---------------------------------------------------------------- layout

interface Row {
  start: number;
  end: number; // inclusive
  height: number;
}

/** Justified rows: fill `width` at roughly `target` height, never fewer than `minPerRow` per row. */
export function justifyRows(ratios: number[], width: number, target: number, gap: number, minPerRow: number): Row[] {
  const rows: Row[] = [];
  const fit = (sum: number, count: number) => (width - gap * (count - 1)) / sum;
  let start = 0;
  while (start < ratios.length) {
    let sum = 0;
    let closed = false;
    for (let end = start; end < ratios.length; end++) {
      sum += ratios[end];
      const count = end - start + 1;
      const h = fit(sum, count);
      if (h <= target && count >= minPerRow) {
        // Stop here or one photo earlier, whichever lands closer to the target height.
        const prev = count - 1;
        if (prev >= minPerRow) {
          const hPrev = fit(sum - ratios[end], prev);
          if (Math.abs(hPrev - target) < Math.abs(h - target)) {
            rows.push({ start, end: end - 1, height: hPrev });
            start = end;
            closed = true;
            break;
          }
        }
        rows.push({ start, end, height: h });
        start = end + 1;
        closed = true;
        break;
      }
    }
    if (!closed) {
      // The last row: natural height, unless even that would overflow.
      const count = ratios.length - start;
      rows.push({ start, end: ratios.length - 1, height: Math.min(target, fit(sum, count)) });
      break;
    }
  }
  return rows;
}

function creditName(c: LightboxImage["credit"]) {
  return typeof c === "string" ? c : c?.name;
}

// ---------------------------------------------------------------- gallery

export interface LightboxProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  images: LightboxImage[];
  /** Target row height in px. */
  rowHeight?: number;
  /** Space between photos in px. */
  gap?: number;
  /** Zoom out of the thumbnail with a ripple; false (or reduced motion) fades instead. */
  rippleZoom?: boolean;
  /** Fewest photos in a row (the last row may have fewer). */
  minPerRow?: number;
}

export function Lightbox({ images, rowHeight = 240, gap = 8, rippleZoom = true, minPerRow = 2, className, style, ...props }: LightboxProps) {
  const reduced = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const tiles = useRef<(HTMLElement | null)[]>([]);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState<number | null>(null);
  const [origin, setOrigin] = useState<Rect | null>(null);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const ratios = useMemo(() => images.map((im) => (im.width > 0 && im.height > 0 ? im.width / im.height : 1)), [images]);
  const rows = useMemo(() => (width > 0 ? justifyRows(ratios, width, rowHeight, gap, Math.max(1, minPerRow)) : []), [ratios, width, rowHeight, gap, minPerRow]);

  const rectOf = useCallback((i: number): Rect | null => {
    const el = tiles.current[i];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    // Only zoom back to a tile that's on screen.
    if (r.bottom < 0 || r.top > window.innerHeight || r.width === 0) return null;
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }, []);

  const open = (i: number) => {
    setOrigin(rippleZoom && !reduced ? rectOf(i) : null);
    setIndex(i);
    if (!rippleZoom || reduced) return;
    // The wave: every other tile dips, later the further it is from the one pressed.
    const from = tiles.current[i]?.getBoundingClientRect();
    if (!from) return;
    const cx = from.left + from.width / 2;
    const cy = from.top + from.height / 2;
    tiles.current.forEach((el, j) => {
      if (!el || j === i) return;
      const r = el.getBoundingClientRect();
      const d = Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy);
      animateElement(el, { scale: [1, 0.94, 1], opacity: [1, 0.75, 1] }, { duration: 0.5, delay: Math.min(0.35, d / 1800), ease: EASE });
    });
  };

  if (!images.length) {
    return (
      <div data-slot="lightbox" className={cn("flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-strong p-10 text-center", className)} style={style} {...props}>
        <ImageIcon className="size-6 text-tertiary" />
        <p className="text-sm text-muted-foreground">No photos yet</p>
      </div>
    );
  }

  return (
    <div ref={root} data-slot="lightbox" className={cn("flex w-full min-w-0 flex-col", className)} style={{ gap, minHeight: rows.length ? undefined : rowHeight, ...style }} {...props}>
      {rows.map((row) => {
        return (
          <div key={row.start} data-slot="lightbox-row" className="flex min-w-0" style={{ gap, height: row.height }}>
            {images.slice(row.start, row.end + 1).map((im, k) => {
              const i = row.start + k;
              const name = creditName(im.credit);
              const href = typeof im.credit === "object" ? im.credit.href : undefined;
              const hidden = index === i;
              return (
                <figure
                  key={i}
                  ref={(el) => {
                    tiles.current[i] = el;
                  }}
                  data-slot="lightbox-item"
                  data-index={i}
                  className="group/tile relative m-0 min-w-0 shrink"
                  style={{ width: ratios[i] * row.height, height: row.height, opacity: hidden ? 0 : 1 }}
                >
                  <button
                    ref={(el) => {
                      buttons.current[i] = el;
                    }}
                    type="button"
                    aria-label={im.alt}
                    aria-haspopup="dialog"
                    data-sound="open"
                    onClick={() => open(i)}
                    className="peer absolute inset-0 z-10 cursor-zoom-in rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  />
                  <div data-slot="lightbox-frame" className="absolute inset-0 overflow-hidden rounded-md bg-muted transition-[scale] duration-150 peer-active:scale-[0.97] motion-reduce:peer-active:scale-100">
                    <Thumb image={im} width={ratios[i] * row.height} />
                    <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-border ring-inset" />
                  </div>
                  {name && (
                    <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex p-2 opacity-0 transition-opacity duration-200 group-hover/tile:opacity-100 group-has-focus-visible/tile:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none">
                      {href ? (
                        <a href={href} target="_blank" rel="noopener noreferrer" className="pointer-events-auto max-w-full truncate rounded-full bg-background/85 px-2 py-0.5 text-xs text-foreground backdrop-blur-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
                          {name}
                        </a>
                      ) : (
                        <span className="max-w-full truncate rounded-full bg-background/85 px-2 py-0.5 text-xs text-foreground backdrop-blur-sm">{name}</span>
                      )}
                    </figcaption>
                  )}
                </figure>
              );
            })}
          </div>
        );
      })}

      <LightboxViewer
        images={images}
        index={index}
        onIndexChange={setIndex}
        origin={origin}
        getThumbRect={rippleZoom && !reduced ? rectOf : undefined}
        rippleZoom={rippleZoom}
        onCloseFocus={(i) => buttons.current[i]?.focus({ preventScroll: false })}
      />
    </div>
  );
}

function Thumb({ image, width }: { image: LightboxImage; width: number }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <img
      src={image.src}
      srcSet={image.srcSet}
      sizes={image.srcSet ? `${Math.ceil(width)}px` : undefined}
      alt=""
      width={image.width}
      height={image.height}
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={() => setLoaded(true)}
      ref={(el) => {
        if (el?.complete && el.naturalWidth > 0 && !loaded) setLoaded(true);
      }}
      data-loaded={loaded || undefined}
      className="absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-300 data-loaded:opacity-100 motion-reduce:transition-none"
    />
  );
}

// ---------------------------------------------------------------- viewer

export interface LightboxViewerProps {
  images: LightboxImage[];
  /** The photo shown; null closes the viewer. */
  index: number | null;
  onIndexChange: (index: number | null) => void;
  /** Where the opening photo grows from (its thumbnail, in viewport px). Omit to fade in. */
  origin?: Rect | null;
  /** Where photo `i` should fly back to on close. Omit (or return null) to fade out. */
  getThumbRect?: (i: number) => Rect | null;
  rippleZoom?: boolean;
  /** Called after closing with the photo that was showing, to return focus to its thumbnail. */
  onCloseFocus?: (index: number) => void;
}

/** The window's size, re-rendering on resize while `active`. */
function useViewport(active: boolean) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const on = () => setTick((n) => n + 1);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [active]);
  return typeof window === "undefined" ? { w: 1024, h: 768 } : { w: window.innerWidth, h: window.innerHeight };
}

/** Where a photo sits in the viewer: as large as fits between the top bar and the caption. */
function stageRect(im: LightboxImage, vw: number, vh: number): Rect {
  const padX = vw < 640 ? 12 : 72;
  const top = 56;
  const bottom = vw < 640 ? 88 : 80;
  const availW = Math.max(40, vw - padX * 2);
  const availH = Math.max(40, vh - top - bottom);
  const w = im.width || 1;
  const h = im.height || 1;
  const s = Math.min(availW / w, availH / h, Math.max(1, 1200 / Math.max(w, h)));
  const width = w * s;
  const height = h * s;
  return { left: (vw - width) / 2, top: top + (availH - height) / 2, width, height };
}

export function LightboxViewer({ images, index, onIndexChange, origin = null, getThumbRect, rippleZoom = true, onCloseFocus }: LightboxViewerProps) {
  const reduced = useReducedMotion();
  const zoom = rippleZoom && !reduced;
  const open = index !== null && images.length > 0;
  const i = open ? Math.min(Math.max(0, index), images.length - 1) : 0;
  const im = images[i];
  const vp = useViewport(open);
  const [closing, setClosing] = useState<{ to: Rect | null } | null>(null);
  const [dir, setDir] = useState(0);
  const [navigated, setNavigated] = useState(false);
  // The photo the viewer opened on (only that one zooms out of its thumbnail).
  const opened = useRef<number | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current) opened.current = i;
  wasOpen.current = open;
  const lastIndex = useRef(i);
  lastIndex.current = i;

  // Reset once closed, ready for the next opening.
  useEffect(() => {
    if (open) return;
    setNavigated(false);
    setClosing(null);
    setDir(0);
  }, [open]);

  const finish = useCallback(() => {
    setClosing(null);
    onIndexChange(null);
  }, [onIndexChange]);

  const requestClose = useCallback(() => {
    if (closing) return;
    setClosing({ to: zoom && getThumbRect ? getThumbRect(lastIndex.current) : null });
  }, [closing, zoom, getThumbRect]);

  // A safety net in case the closing animation is interrupted.
  useEffect(() => {
    if (!closing) return;
    const t = window.setTimeout(finish, 700);
    return () => window.clearTimeout(t);
  }, [closing, finish]);

  const go = useCallback(
    (to: number) => {
      if (!open || closing || images.length < 2) return;
      const next = (to + images.length) % images.length;
      if (next === i) return;
      setDir(to > i ? 1 : -1);
      setNavigated(true);
      onIndexChange(next);
    },
    [open, closing, images.length, i, onIndexChange],
  );

  // Preload the neighbours.
  useEffect(() => {
    if (!open || images.length < 2) return;
    for (const j of [i - 1, i + 1]) {
      const n = images[(j + images.length) % images.length];
      const img = new Image();
      if (n.srcSet) img.srcset = n.srcSet;
      img.src = n.src;
    }
  }, [open, i, images]);

  // Swipe on touch.
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType === "mouse") return;
    swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onPointerUp = (e: ReactPointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) go(dx < 0 ? i + 1 : i - 1);
    else if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.3) requestClose();
  };

  if (!open || !im) return <DialogPrimitive.Root open={false} />;

  const target = stageRect(im, vp.w, vp.h);
  const fromOrigin = zoom && origin && !navigated && opened.current === i;
  const toRect = closing?.to ?? null;
  const center = (r: Rect | null) => (r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: vp.w / 2, y: vp.h / 2 });
  const o = center(origin);
  const c = center(toRect);
  const radius = Math.hypot(Math.max(o.x, vp.w - o.x), Math.max(o.y, vp.h - o.y)) + 8;
  const transformTo = (r: Rect) => ({ x: r.left - target.left, y: r.top - target.top, scaleX: r.width / target.width, scaleY: r.height / target.height });
  const name = creditName(im.credit);
  const href = typeof im.credit === "object" ? im.credit.href : undefined;

  return (
    <DialogPrimitive.Root open onOpenChange={(v) => !v && requestClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay asChild>
          <motion.div
            data-slot="lightbox-backdrop"
            className="fixed inset-0 z-50 bg-background/95 backdrop-blur-sm"
            initial={zoom && origin ? { clipPath: `circle(0px at ${o.x}px ${o.y}px)`, opacity: 1 } : { opacity: 0 }}
            animate={
              closing
                ? zoom && toRect
                  ? { clipPath: `circle(0px at ${c.x}px ${c.y}px)`, opacity: 1 }
                  : { opacity: 0 }
                : zoom && origin
                  ? { clipPath: `circle(${radius}px at ${o.x}px ${o.y}px)`, opacity: 1 }
                  : { opacity: 1 }
            }
            transition={{ duration: closing ? DUR.slow * 0.9 : 0.55, ease: EASE }}
          />
        </DialogPrimitive.Overlay>
        <DialogPrimitive.Content
          data-slot="lightbox-viewer"
          className="fixed inset-0 z-50 touch-none outline-none select-none"
          onEscapeKeyDown={(e) => {
            e.preventDefault();
            requestClose();
          }}
          onPointerDownOutside={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => {
            if (!onCloseFocus) return;
            e.preventDefault();
            onCloseFocus(i);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") go(i + 1);
            else if (e.key === "ArrowLeft") go(i - 1);
            else if (e.key === "Home") go(0);
            else if (e.key === "End") go(images.length - 1);
            else return;
            e.preventDefault();
          }}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (swipe.current = null)}
        >
          <DialogPrimitive.Title className="sr-only">Photo viewer</DialogPrimitive.Title>
          {/* Clicking anywhere off the photo closes. */}
          <div aria-hidden className="absolute inset-0 cursor-zoom-out" onClick={requestClose} />

          <AnimatePresence initial={true} custom={dir}>
            <motion.div
              key={i}
              custom={dir}
              data-slot="lightbox-photo"
              className="pointer-events-none absolute overflow-hidden rounded-lg bg-muted"
              style={{ left: target.left, top: target.top, width: target.width, height: target.height, transformOrigin: "0 0" }}
              variants={{
                enter: (d: number) => (fromOrigin && origin ? { ...transformTo(origin), opacity: 1 } : zoom && d ? { x: d * 64, opacity: 0, scaleX: 1, scaleY: 1, y: 0 } : { opacity: 0, x: 0, y: 0, scaleX: reduced || !zoom ? 1 : 0.97, scaleY: reduced || !zoom ? 1 : 0.97 }),
                center: { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1 },
                leave: (d: number) => (zoom && d ? { x: d * -64, opacity: 0 } : { opacity: 0 }),
                closing: toRect ? { ...transformTo(toRect), opacity: 1 } : { opacity: 0, scaleX: zoom ? 0.97 : 1, scaleY: zoom ? 0.97 : 1 },
              }}
              initial="enter"
              animate={closing ? "closing" : "center"}
              exit="leave"
              transition={{ duration: fromOrigin || closing ? 0.42 : DUR.slow * 0.8, ease: EASE }}
              onAnimationComplete={(def) => {
                if (def === "closing") finish();
              }}
            >
              <ViewerImage image={im} />
            </motion.div>
          </AnimatePresence>

          {/* Chrome: counter, close, arrows, caption. */}
          <motion.div
            className="pointer-events-none absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: closing ? 0 : 1 }}
            transition={{ duration: DUR.base, ease: EASE, delay: closing ? 0 : 0.15 }}
          >
            <div className="pointer-events-auto absolute inset-x-0 top-0 flex h-14 items-center justify-between px-3 sm:px-5">
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {i + 1} / {images.length}
              </span>
              <button
                type="button"
                data-sound="close"
                aria-label="Close"
                onClick={requestClose}
                className="flex size-9 items-center justify-center rounded-full text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/25"
              >
                <X className="size-4.5" />
              </button>
            </div>
            {images.length > 1 && (
              <>
                <NavButton side="prev" onClick={() => go(i - 1)} />
                <NavButton side="next" onClick={() => go(i + 1)} />
              </>
            )}
            <DialogPrimitive.Description asChild>
              <div className="pointer-events-auto absolute inset-x-0 bottom-0 flex min-h-20 flex-col items-center justify-center gap-0.5 px-16 pb-3 text-center sm:px-24" aria-live="polite">
                <p className="line-clamp-2 text-sm text-foreground">{im.alt}</p>
                {name && (
                  <p className="text-xs text-muted-foreground">
                    Photo by{" "}
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30">
                        {name}
                      </a>
                    ) : (
                      name
                    )}
                  </p>
                )}
              </div>
            </DialogPrimitive.Description>
          </motion.div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function ViewerImage({ image }: { image: LightboxImage }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <img
      src={image.src}
      srcSet={image.srcSet}
      sizes={image.srcSet ? "100vw" : undefined}
      alt={image.alt}
      draggable={false}
      onLoad={() => setLoaded(true)}
      ref={(el) => {
        if (el?.complete && el.naturalWidth > 0 && !loaded) setLoaded(true);
      }}
      className={cn("size-full object-cover transition-opacity duration-200 motion-reduce:transition-none", loaded ? "opacity-100" : "opacity-0")}
    />
  );
}

function NavButton({ side, onClick }: { side: "prev" | "next"; onClick: () => void }) {
  const Icon = side === "prev" ? CaretLeft : ChevronRight;
  return (
    <button
      type="button"
      data-sound="tap"
      aria-label={side === "prev" ? "Previous photo" : "Next photo"}
      onClick={onClick}
      className={cn(
        "pointer-events-auto absolute flex size-10 items-center justify-center rounded-full bg-background/80 text-foreground k-raise outline-none backdrop-blur-sm transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/25",
        // Beside the photo on wide screens, along the bottom bar on phones.
        "max-sm:bottom-5 sm:top-1/2 sm:-translate-y-1/2",
        side === "prev" ? "left-3 sm:left-4" : "right-3 sm:right-4",
      )}
    >
      <Icon className="size-4.5" weight="bold" />
    </button>
  );
}
