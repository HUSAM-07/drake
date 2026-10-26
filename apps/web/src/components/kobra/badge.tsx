// Badge (Kobra): a compact status or category label. A tinted pill per tone: Kobra's blue /
// green / amber / grey become our info / success / warning / neutral, plus destructive and the
// chart hues for categories. `render` swaps the element (a link badge, a button badge); as a link
// or button it gains a hover tint, a press and a focus ring. Icons sit at 12px. Long labels: wrap
// the text in <span className="truncate"> and cap the badge's width. BadgeDismiss is a small × for removable badges (filters, tags).
import type { ButtonHTMLAttributes, HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "@/components/icons-kobra";
import { cn, renderElement, type RenderProp } from "./_shared";

export const badgeVariants = cva(
  [
    "inline-flex max-w-full shrink-0 items-center gap-1 rounded-full border font-medium whitespace-nowrap outline-none",
    "transition-[color,background-color,border-color,scale] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
    "focus-visible:ring-3 focus-visible:ring-ring/25",
    "[&_svg]:pointer-events-none [&_svg]:size-3 [&_svg]:shrink-0",
    "has-[>[data-slot=badge-dismiss]:last-child]:pe-0.5",
    // Interactive badges (render={<a/>} or <button>): a hover tint and a slight press.
    "[a&]:cursor-pointer [button&]:cursor-pointer [a&]:hover:border-current/35 [button&]:hover:border-current/35",
    "[a&]:active:scale-[0.97] [button&]:active:scale-[0.97] motion-reduce:active:scale-100",
  ],
  {
    variants: {
      tone: {
        neutral: "border-border bg-muted text-muted-foreground [a&]:hover:text-foreground [button&]:hover:text-foreground",
        info: "border-info/20 bg-info-subtle text-info",
        success: "border-success/20 bg-success-subtle text-success",
        warning: "border-warning/25 bg-warning-subtle text-warning",
        destructive: "border-destructive/20 bg-destructive-subtle text-destructive",
        brand: "border-brand/20 bg-brand-subtle text-brand",
        solid: "border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary-hover [button&]:hover:bg-primary-hover",
        outline: "border-strong bg-transparent text-foreground [a&]:hover:bg-accent [button&]:hover:bg-accent",
        violet: "border-chart-4/20 bg-chart-4/12 text-chart-4",
        teal: "border-chart-6/20 bg-chart-6/12 text-chart-6",
        rose: "border-chart-7/20 bg-chart-7/12 text-chart-7",
        amber: "border-chart-5/25 bg-chart-5/12 text-chart-5",
      },
      size: {
        sm: "h-5 px-1.5 text-[11px]",
        md: "h-6 px-2 text-xs",
        lg: "h-7 px-2.5 text-[13px] [&_svg]:size-3.5",
      },
    },
    defaultVariants: { tone: "neutral", size: "md" },
  },
);

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>;

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {
  render?: RenderProp;
}

export function Badge({ className, tone, size, render, ...props }: BadgeProps) {
  return renderElement(render, "span", { "data-slot": "badge", "data-tone": tone ?? "neutral", className: cn(badgeVariants({ tone, size }), className), ...props });
}

/** A small × inside a badge that removes it. Label it with what it removes. */
export function BadgeDismiss({ className, "aria-label": label = "Remove", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      data-slot="badge-dismiss"
      data-sound="tap"
      aria-label={label}
      className={cn(
        "-me-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full opacity-70 outline-none transition-[opacity,background-color] hover:bg-current/15 hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-current/40 [&_svg]:size-2.5!",
        className,
      )}
      {...props}
    >
      <X weight="bold" />
    </button>
  );
}
