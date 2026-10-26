// Progress (Kobra): the completion state of a task, on Radix Progress. Five parts you arrange:
// Progress (the progressbar), ProgressTrack, ProgressIndicator, ProgressLabel and ProgressValue.
// The bar eases to each new value and the value text counts along; `value={null}` is the
// indeterminate state (a sliding bar). Three sizes and tones: ink by default, turning green when
// complete (tone "auto"), or a fixed success / warning / destructive / brand. With no children it
// draws just the track. Loops pause offscreen; reduced motion jumps straight to each value.
import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentProps, type HTMLAttributes, type ReactNode } from "react";
import { Progress as ProgressPrimitive } from "radix-ui";
import { animate, useInView } from "motion/react";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";
import "./styles/progress.css";

export type ProgressSize = "sm" | "md" | "lg";
export type ProgressTone = "auto" | "default" | "success" | "warning" | "destructive" | "brand";

interface Ctx {
  value: number | null;
  max: number;
  pct: number;
  complete: boolean;
  tone: ProgressTone;
  size: ProgressSize;
  labelId: string;
}
const ProgressContext = createContext<Ctx | null>(null);
function useProgress(part: string) {
  const ctx = useContext(ProgressContext);
  if (!ctx) throw new Error(`<${part}> must be used inside <Progress>`);
  return ctx;
}

export interface ProgressProps extends Omit<ComponentProps<typeof ProgressPrimitive.Root>, "value" | "defaultValue"> {
  /** 0…max, or null for indeterminate. */
  value?: number | null;
  /** The starting value when `value` isn't passed. */
  defaultValue?: number | null;
  max?: number;
  size?: ProgressSize;
  tone?: ProgressTone;
  disabled?: boolean;
}

export function Progress({ value, defaultValue = null, max = 100, size = "sm", tone = "auto", disabled, className, children, ...props }: ProgressProps) {
  const labelId = useId();
  const raw = value === undefined ? defaultValue : value;
  const v = raw == null || Number.isNaN(raw) ? null : Math.min(Math.max(raw, 0), max);
  const pct = v == null ? 0 : (v / max) * 100;
  const complete = v != null && v >= max;
  return (
    <ProgressContext.Provider value={{ value: v, max, pct, complete, tone, size, labelId }}>
      <ProgressPrimitive.Root
        data-slot="progress"
        data-size={size}
        data-complete={complete ? "" : undefined}
        data-disabled={disabled ? "" : undefined}
        value={v}
        max={max}
        aria-labelledby={props["aria-label"] ? undefined : labelId}
        getValueLabel={(val, m) => `${Math.round((val / m) * 100)}%`}
        className={cn("flex w-full flex-wrap items-center gap-x-3 gap-y-2 data-disabled:opacity-50", className)}
        {...props}
      >
        {children ?? (
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        )}
      </ProgressPrimitive.Root>
    </ProgressContext.Provider>
  );
}

const TRACK: Record<ProgressSize, string> = { sm: "h-1", md: "h-1.5", lg: "h-2.5" };

export function ProgressTrack({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const { size } = useProgress("ProgressTrack");
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "120px" });
  return (
    <div
      ref={ref}
      data-slot="progress-track"
      data-paused={inView ? undefined : ""}
      className={cn("relative w-full overflow-hidden rounded-full bg-muted", TRACK[size], className)}
      {...props}
    />
  );
}

const TONE: Record<Exclude<ProgressTone, "auto">, string> = {
  default: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
  brand: "bg-brand",
};

export function ProgressIndicator({ className, style, ...props }: ComponentProps<typeof ProgressPrimitive.Indicator>) {
  const { value, pct, complete, tone } = useProgress("ProgressIndicator");
  const resolved = tone === "auto" ? (complete ? "success" : "default") : tone;
  const indeterminate = value == null;
  return (
    <ProgressPrimitive.Indicator
      data-slot="progress-indicator"
      className={cn(
        "absolute inset-y-0 start-0 rounded-full",
        TONE[resolved],
        indeterminate
          ? "k-progress-indeterminate"
          : "transition-[width,background-color] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        className,
      )}
      style={indeterminate ? style : { width: `${pct}%`, ...style }}
      {...props}
    />
  );
}

/** Names the bar (it labels the progressbar for screen readers). */
export function ProgressLabel({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  const { labelId } = useProgress("ProgressLabel");
  return <span id={labelId} data-slot="progress-label" className={cn("min-w-0 truncate text-sm font-medium text-foreground", className)} {...props} />;
}

export interface ProgressValueProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
  /** Format the number yourself: (percent, value, max) => node. Defaults to "68%". */
  children?: (percent: number, value: number | null, max: number) => ReactNode;
  /** Shown while indeterminate. */
  indeterminateText?: ReactNode;
}

/** The value as text; it counts toward each new value instead of jumping. */
export function ProgressValue({ className, children, indeterminateText = "Working…", ...props }: ProgressValueProps) {
  const { value, max, pct } = useProgress("ProgressValue");
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(pct);
  const from = useRef(pct);
  useEffect(() => {
    if (reduced) {
      from.current = pct;
      setShown(pct);
      return;
    }
    const controls = animate(from.current, pct, { duration: DUR.slow, ease: EASE, onUpdate: (n) => ((from.current = n), setShown(n)) });
    return () => controls.stop();
  }, [pct, reduced]);
  return (
    <span data-slot="progress-value" aria-hidden className={cn("ms-auto shrink-0 text-sm text-muted-foreground tabular-nums", className)} {...props}>
      {value == null ? indeterminateText : children ? children(Math.round(shown), value, max) : `${Math.round(shown)}%`}
    </span>
  );
}
