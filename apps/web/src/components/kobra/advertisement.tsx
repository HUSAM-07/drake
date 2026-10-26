// Advertisement (Kobra): a sponsor slot that turns through its ads on a line that fills. Each ad
// is a logo tile, a name with an external-link arrow, the "Sponsored" label and a short body, all
// one link that opens in a new tab. A hairline along the bottom fills over `interval`, then the
// next ad cross-fades in. It pauses while hovered or focused, while scrolled offscreen and while
// the tab is hidden; dots switch ads by hand. Under reduced motion the line doesn't animate and a
// "2 / 3" counter shows instead. With no ads the slot renders nothing; with one it just sits.
import { useCallback, useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { ArrowUpRight } from "@/components/icons-kobra";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";

export interface Ad {
  title: string;
  body: string;
  href: string;
  /** A logo, ideally square; it sits in a 40px tile. */
  logo?: ReactNode;
}

export interface AdvertisementProps extends HTMLAttributes<HTMLElement> {
  ads: Ad[];
  /** Milliseconds each ad stays up. */
  interval?: number;
  /** The small label under the name (and the slot's accessible name). */
  label?: string;
}

export function Advertisement({ ads, interval = 9000, label = "Sponsored", className, onPointerEnter, onPointerLeave, onFocus, onBlur, ...props }: AdvertisementProps) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tabVisible, setTabVisible] = useState(() => typeof document === "undefined" || document.visibilityState === "visible");
  const elapsed = useRef(0);
  const count = ads.length;
  const i = count ? index % count : 0;
  const running = count > 1 && inView && tabVisible && !hovered && !focused;

  useEffect(() => {
    const onVis = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const go = useCallback(
    (next: number) => {
      elapsed.current = 0;
      if (bar.current) bar.current.style.transform = "scaleX(0)";
      setIndex(((next % count) + count) % count);
    },
    [count],
  );

  // The clock: accumulates only while running, so a pause resumes where the line stopped.
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      elapsed.current += now - last;
      last = now;
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, elapsed.current / interval)})`;
      if (elapsed.current >= interval) {
        go(i + 1);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, interval, i, go]);

  if (!count) return null;
  const ad = ads[i];

  return (
    <aside
      ref={ref}
      data-slot="advertisement"
      aria-label={label}
      data-paused={!running || undefined}
      className={cn("group/advertisement w-full max-w-72", className)}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setHovered(true);
        onPointerEnter?.(e);
      }}
      onPointerLeave={(e) => {
        setHovered(false);
        onPointerLeave?.(e);
      }}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
        onBlur?.(e);
      }}
      {...props}
    >
      <div className="grid" aria-live={focused || hovered ? "polite" : "off"}>
        <AnimatePresence initial={false}>
          <motion.a
            key={i}
            href={ad.href}
            target="_blank"
            rel="noopener noreferrer"
            data-slot="advertisement-card"
            className="group/card col-start-1 row-start-1 -mx-3 block min-w-0 rounded-xl p-3 outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/25"
            initial={reduced ? { opacity: 0 } : { opacity: 0, filter: "blur(3px)", y: 4 }}
            animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, filter: "blur(3px)", y: -4 }}
            transition={{ duration: DUR.slow, ease: EASE }}
          >
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-muted [&>svg]:size-6 [&>img]:size-full [&>img]:object-cover" aria-hidden>
                {ad.logo}
              </span>
              <div className="min-w-0">
                <p className="flex min-w-0 items-center gap-1 text-[15px] leading-5 font-medium text-foreground">
                  <span className="truncate" title={ad.title}>
                    {ad.title}
                  </span>
                  <ArrowUpRight weight="bold" aria-hidden className="size-3.5 shrink-0 text-tertiary transition-[color,translate] duration-150 group-hover/card:translate-x-px group-hover/card:-translate-y-px group-hover/card:text-muted-foreground motion-reduce:transition-none motion-reduce:group-hover/card:translate-none" />
                  <span className="sr-only">(opens in a new tab)</span>
                </p>
                <p className="text-[13px] leading-5 text-muted-foreground">{label}</p>
              </div>
            </div>
            <p className="mt-3 line-clamp-3 min-h-15 text-sm leading-5 text-pretty text-muted-foreground">{ad.body}</p>
          </motion.a>
        </AnimatePresence>
      </div>

      {count > 1 && (
        <>
          {!reduced && (
            <div aria-hidden data-slot="advertisement-progress" className="mt-2 h-px w-full overflow-hidden bg-border">
              <div ref={bar} className="h-px origin-left bg-muted-foreground/60 rtl:origin-right" style={{ transform: `scaleX(${elapsed.current / interval})` }} />
            </div>
          )}
          <div className="mt-2 flex items-center justify-between gap-3">
            <div className="-ms-1.5 flex items-center" role="group" aria-label="Choose an ad">
              {ads.map((a, j) => (
                <button
                  key={j}
                  type="button"
                  data-sound="select"
                  aria-label={`Show ${a.title} (${j + 1} of ${count})`}
                  aria-current={j === i || undefined}
                  onClick={() => go(j)}
                  className="group/dot flex size-6 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/25"
                >
                  <span className={cn("h-1.5 rounded-full transition-[width,background-color] duration-250 motion-reduce:transition-none", j === i ? "w-3.5 bg-foreground/70" : "w-1.5 bg-strong group-hover/dot:bg-muted-foreground")} />
                </button>
              ))}
            </div>
            {reduced && (
              <span className="font-mono text-[11px] text-tertiary tabular-nums" aria-hidden>
                {i + 1} / {count}
              </span>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
