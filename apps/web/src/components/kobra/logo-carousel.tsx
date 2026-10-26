// Logo Carousel (Kobra): a wall of logos, shown a few at a time. The logos (LogoCarouselItem
// children) are dealt round-robin into `slots` columns; every `interval` each column swaps to its
// next logo with a short blur, fade and slide, one column after another. It pauses while
// offscreen, on hover and while focused, and under reduced motion it holds still on the first
// set. Accepts native <div> props.
import { Children, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";

export interface LogoCarouselProps extends ComponentProps<"div"> {
  /** How many logos show at once. */
  slots?: number;
  /** Milliseconds between swaps. */
  interval?: number;
  /** Delay between one column swapping and the next, in ms. */
  stagger?: number;
}

export function LogoCarousel({ slots = 4, interval = 2800, stagger = 90, className, children, onPointerEnter, onPointerLeave, onFocus, onBlur, ...props }: LogoCarouselProps) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "80px" });
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tick, setTick] = useState(0);

  const logos = Children.toArray(children);
  const count = Math.max(1, Math.min(slots, logos.length));
  const columns: ReactNode[][] = Array.from({ length: count }, () => []);
  logos.forEach((logo, i) => columns[i % count]!.push(logo));
  const cycles = columns.some((c) => c.length > 1);

  const running = inView && !hover && !focused && !reduced && cycles;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setTick((t) => t + 1), interval);
    return () => window.clearInterval(id);
  }, [running, interval]);

  if (logos.length === 0) return null;

  return (
    <div
      ref={ref}
      data-slot="logo-carousel"
      role="group"
      data-paused={!running || undefined}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        if (e.pointerType === "mouse") setHover(true);
      }}
      onPointerLeave={(e) => {
        onPointerLeave?.(e);
        setHover(false);
      }}
      onFocus={(e) => {
        onFocus?.(e);
        setFocused(true);
      }}
      onBlur={(e) => {
        onBlur?.(e);
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      className={cn("flex w-full min-w-0 items-center justify-center gap-6 sm:gap-12", className)}
      {...props}
    >
      {columns.map((column, c) => {
        const index = tick % column.length;
        const delay = (c * stagger) / 1000;
        return (
          <div key={c} className="grid min-w-0 shrink place-items-center">
            <AnimatePresence initial={false}>
              <motion.div
                key={index}
                className="col-start-1 row-start-1 flex min-w-0 items-center justify-center"
                initial={{ opacity: 0, y: 10, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: DUR.slow, ease: EASE, delay: delay + 0.08 } }}
                exit={{ opacity: 0, y: -10, filter: "blur(6px)", transition: { duration: DUR.base, ease: EASE, delay } }}
              >
                {column[index]}
              </motion.div>
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

export interface LogoCarouselItemProps extends ComponentProps<"span"> {
  /** The logo itself (an IntegrationLogo, an <img>, an SVG wordmark). */
  logo: ReactNode;
  /** The name, shown beside the mark from `sm` up and always given to screen readers. */
  name: string;
  href?: string;
}

export function LogoCarouselItem({ logo, name, href, className, ...props }: LogoCarouselItemProps) {
  const body = (
    <>
      <span aria-hidden className="flex shrink-0">
        {logo}
      </span>
      <span className="max-sm:sr-only truncate text-[15px] font-medium tracking-tight">{name}</span>
    </>
  );
  const classes = cn(
    "flex min-w-0 items-center gap-2 rounded-md py-2 text-muted-foreground opacity-75 transition-[opacity,color] duration-150 hover:text-foreground hover:opacity-100",
    className,
  );
  return href ? (
    <a data-slot="logo-carousel-mark" href={href} target="_blank" rel="noreferrer" className={cn(classes, "outline-none focus-visible:ring-2 focus-visible:ring-ring/30")} {...(props as ComponentProps<"a">)}>
      {body}
    </a>
  ) : (
    <span data-slot="logo-carousel-mark" className={classes} {...props}>
      {body}
    </span>
  );
}
