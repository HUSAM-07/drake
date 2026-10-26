// Marker (Kobra): a labeled point or status marker, for activity feeds, timelines and chat
// transcripts. Marker lays out an icon and a short line ("Build passed in 42s"); with
// variant="separator" it becomes a divider with a centred label ("Today"). MarkerIcon holds a
// glyph, MarkerIndicator a status dot (idle, running with a soft pulse, success, warning, error),
// MarkerContent the text (links inside it are underlined). `render` swaps Marker's element, e.g.
// an <li> in a list or an <a>.
import { useRef, type HTMLAttributes } from "react";
import { useInView } from "motion/react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn, renderElement, useReducedMotion, type RenderProp } from "./_shared";

const markerVariants = cva(
  "group/marker relative flex min-h-5 w-full min-w-0 items-center gap-2 text-start text-sm text-muted-foreground [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "",
        // Hairlines either side of a centred label.
        separator: "justify-center before:h-px before:min-w-4 before:flex-1 before:bg-border after:h-px after:min-w-4 after:flex-1 after:bg-border text-xs",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface MarkerProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof markerVariants> {
  render?: RenderProp;
}

export function Marker({ variant, render, className, ...props }: MarkerProps) {
  const v = variant ?? "default";
  return renderElement(render, "div", {
    "data-slot": "marker",
    "data-variant": v,
    role: v === "separator" ? "separator" : undefined,
    "aria-orientation": v === "separator" ? "horizontal" : undefined,
    className: cn(markerVariants({ variant: v }), className),
    ...props,
  });
}

/** The glyph before the text. Colour it with a text utility (text-success, text-destructive…). */
export function MarkerIcon({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span data-slot="marker-icon" aria-hidden className={cn("inline-flex size-4 shrink-0 items-center justify-center [&_svg:not([class*='size-'])]:size-4", className)} {...props} />;
}

/** The marker's text. Wraps rather than overflowing; links inside are underlined. */
export function MarkerContent({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      data-slot="marker-content"
      className={cn(
        "min-w-0 wrap-break-word group-data-[variant=separator]/marker:flex-none group-data-[variant=separator]/marker:px-1 group-data-[variant=separator]/marker:text-center",
        "[&_a]:underline [&_a]:underline-offset-3 [&_a]:transition-colors [&_a:hover]:text-foreground [&_strong]:font-medium [&_strong]:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export type MarkerStatus = "idle" | "running" | "success" | "warning" | "error";

const STATUS_DOT: Record<MarkerStatus, string> = {
  idle: "bg-tertiary",
  running: "bg-running",
  success: "bg-success",
  warning: "bg-warning",
  error: "bg-destructive",
};
const STATUS_LABEL: Record<MarkerStatus, string> = { idle: "Idle", running: "Running", success: "Succeeded", warning: "Needs attention", error: "Failed" };

/** A status dot in the icon slot. `running` pulses (paused offscreen, still under reduced motion). */
export function MarkerIndicator({ status = "idle", label, className, ...props }: HTMLAttributes<HTMLSpanElement> & { status?: MarkerStatus; label?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref);
  const reduced = useReducedMotion();
  const pulse = status === "running" && inView && !reduced;
  return (
    <span
      ref={ref}
      data-slot="marker-indicator"
      data-status={status}
      role="img"
      aria-label={label ?? STATUS_LABEL[status]}
      className={cn("relative inline-flex size-4 shrink-0 items-center justify-center", className)}
      {...props}
    >
      {pulse && <span aria-hidden className={cn("absolute size-2 animate-ping rounded-full opacity-60", STATUS_DOT[status])} />}
      <span aria-hidden className={cn("relative size-2 rounded-full", STATUS_DOT[status], status === "idle" && "bg-transparent ring-[1.5px] ring-tertiary ring-inset")} />
    </span>
  );
}
