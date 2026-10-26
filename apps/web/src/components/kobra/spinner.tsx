// Spinner (Kobra): an indeterminate loading indicator in three drawings: a ring arc, a tapered
// gradient arc with a round head, and twelve fading bars. `dynamic` makes the arc breathe as it
// turns; `done` settles any of them into a green disc whose check draws itself, for work that
// finishes in place. SpinnerStatus is the row Kobra demos: the spinner beside a title and a
// detail line, both swapping when the work is done. Loops pause offscreen and stop under reduced
// motion. Inside a labelled control (a loading Button) pass `aria-hidden` so it isn't read twice.
import { useRef, type CSSProperties, type ReactNode, type SVGProps } from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";
import "./styles/spinner.css";

export type SpinnerVariant = "default" | "gradient" | "bars";

export interface SpinnerProps extends Omit<SVGProps<SVGSVGElement>, "ref"> {
  variant?: SpinnerVariant;
  /** The arc grows and shrinks as it turns (default and gradient). */
  dynamic?: boolean;
  /** Pixel size of the square. */
  size?: number;
  /** Swap the spinner for a check once the work is finished. */
  done?: boolean;
  /** Read by screen readers. */
  label?: string;
}

export function Spinner({ variant = "default", dynamic = true, size = 20, done = false, label = "Loading", className, "aria-hidden": ariaHidden, ...props }: SpinnerProps) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { margin: "120px" });
  const hidden = ariaHidden === true || ariaHidden === "true";
  const sw = (size * 2.5) / 24;
  return (
    <span
      ref={ref}
      data-slot="spinner"
      data-variant={variant}
      data-state={done ? "done" : "loading"}
      data-paused={inView ? undefined : ""}
      role={hidden ? undefined : "status"}
      aria-label={hidden ? undefined : done ? "Done" : label}
      aria-hidden={hidden || undefined}
      className={cn("relative inline-grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
    >
      <AnimatePresence initial={false}>
        {done ? (
          <motion.svg
            key="done"
            data-slot="spinner-done"
            viewBox="0 0 24 24"
            width={size}
            height={size}
            fill="none"
            aria-hidden
            className="[grid-area:1/1]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: DUR.fast, ease: EASE }}
          >
            <motion.circle
              cx="12"
              cy="12"
              r="10.5"
              className="fill-success"
              initial={reduced ? false : { scale: 0.55 }}
              animate={{ scale: 1 }}
              transition={{ duration: DUR.base, ease: EASE }}
            />
            <motion.path
              d="M7.4 12.4 10.6 15.6 16.6 9.2"
              className="stroke-background"
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={reduced ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: DUR.slow, ease: EASE, delay: reduced ? 0 : 0.12 }}
            />
          </motion.svg>
        ) : variant === "gradient" ? (
          <motion.span
            key="gradient"
            aria-hidden
            className="relative block [grid-area:1/1]"
            style={{ width: size, height: size }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
            transition={{ duration: DUR.fast, ease: EASE }}
          >
            <span
              className="k-spinner-gradient"
              data-dynamic={dynamic ? "" : undefined}
              style={{ inset: (size * 1.5) / 24, "--k-sw": `${sw}px` } as CSSProperties}
            />
          </motion.span>
        ) : (
          <motion.svg
            key="spin"
            viewBox="0 0 24 24"
            width={size}
            height={size}
            fill="none"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
            transition={{ duration: DUR.fast, ease: EASE }}
            {...(props as object)}
            className="text-current [grid-area:1/1]"
          >
            {variant === "bars" ? (
              <g>
                {Array.from({ length: 12 }, (_, i) => (
                  <line
                    key={i}
                    x1="12"
                    y1="2.5"
                    x2="12"
                    y2="6.5"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    transform={`rotate(${i * 30} 12 12)`}
                    style={{
                      opacity: reduced ? 0.2 + (i / 12) * 0.8 : undefined,
                      animation: reduced ? undefined : `k-bar 1s linear ${-1 + i / 12}s infinite`,
                    }}
                  />
                ))}
              </g>
            ) : (
              <g style={{ transformOrigin: "12px 12px", animation: reduced ? undefined : `k-spin ${dynamic ? 1 : 0.8}s linear infinite` }}>
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.16" strokeWidth="2.5" />
                <circle
                  cx="12"
                  cy="12"
                  r="9"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  pathLength={100}
                  strokeDasharray="28 100"
                  style={dynamic && !reduced ? { animation: "k-arc 1.6s ease-in-out infinite" } : undefined}
                />
              </g>
            )}
          </motion.svg>
        )}
      </AnimatePresence>
    </span>
  );
}

export interface SpinnerStatusProps {
  title: ReactNode;
  description?: ReactNode;
  /** Shown instead of title / description once `done`. */
  doneTitle?: ReactNode;
  doneDescription?: ReactNode;
  done?: boolean;
  variant?: SpinnerVariant;
  dynamic?: boolean;
  size?: number;
  className?: string;
}

/** A spinner with a title and a detail line, announced politely as it changes. */
export function SpinnerStatus({ title, description, doneTitle, doneDescription, done = false, variant, dynamic, size = 22, className }: SpinnerStatusProps) {
  const reduced = useReducedMotion();
  const t = done ? (doneTitle ?? title) : title;
  const d = done ? (doneDescription ?? description) : description;
  return (
    <div data-slot="spinner-status" className={cn("flex min-w-0 items-center gap-3", className)}>
      <Spinner variant={variant} dynamic={dynamic} size={size} done={done} aria-hidden className={done ? undefined : "text-foreground"} />
      <div className="grid min-w-0" aria-live="polite">
        <AnimatePresence initial={false}>
          <motion.div
            key={done ? "done" : "busy"}
            className="min-w-0 [grid-area:1/1]"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4, filter: "blur(3px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4, filter: "blur(3px)" }}
            transition={{ duration: DUR.base, ease: EASE }}
          >
            <div className="truncate text-sm leading-tight font-medium text-foreground">{t}</div>
            {d != null && <div className="truncate text-[13px] leading-tight text-muted-foreground">{d}</div>}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
