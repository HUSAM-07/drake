// Button (Kobra): a control that triggers an action. Seven variants (default, destructive,
// outline, secondary, ghost, link, push), five sizes plus icon sizes, a loading state whose label
// cross-fades to the busy text, `rounded` and `flat` switches, and a `render` prop to draw an <a>
// or any element instead. Built on our pill buttons: `rounded` is on by default (DESIGN.md §4);
// `rounded={false}` gives Kobra's 8px corners. The face sinks slightly on press; Push sits on a
// key edge and travels down into it. Focus draws an outline, so it never fights the raised edge.
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn, DUR, EASE, renderElement, useReducedMotion, type RenderProp } from "./_shared";
import { Spinner } from "./spinner";

export const buttonVariants = cva(
  [
    "group/button relative isolate inline-flex shrink-0 cursor-pointer items-center justify-center font-medium whitespace-nowrap select-none",
    "transition-[background-color,color,box-shadow,scale,translate,transform,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
    "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring/40",
    "active:not-data-[variant=push]:not-aria-[haspopup]:scale-[0.97] motion-reduce:active:scale-100",
    "disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45",
    "aria-invalid:outline-2 aria-invalid:outline-offset-2 aria-invalid:outline-destructive/50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90 focus-visible:outline-destructive/50",
        outline: "bg-background text-foreground hover:bg-accent",
        secondary: "bg-secondary text-secondary-foreground hover:bg-muted",
        ghost: "bg-transparent text-foreground hover:bg-accent",
        link: "h-auto! bg-transparent px-0! text-foreground underline-offset-4 hover:underline",
        push: "bg-elevated text-foreground hover:bg-card",
      },
      size: {
        xs: "h-6 gap-1 px-2.5 text-xs [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 px-3 text-[13px] [&_svg:not([class*='size-'])]:size-3.5",
        default: "h-9 gap-2 px-4 text-sm",
        lg: "h-10 gap-2 px-5 text-[15px]",
        xl: "h-12 gap-2.5 px-6 text-base [&_svg:not([class*='size-'])]:size-5",
        icon: "size-9",
        "icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-10 [&_svg:not([class*='size-'])]:size-5",
      },
      rounded: { true: "rounded-full", false: "rounded-lg" },
      flat: { true: "", false: "" },
    },
    compoundVariants: [
      // Raised by default: the solid faces get a hairline and a faint lower edge; flat drops it.
      { variant: ["default", "destructive", "secondary", "outline"], flat: false, className: "k-raise" },
      // A flat outline keeps its hairline, without the lower edge.
      { variant: "outline", flat: true, className: "border border-border" },
      // Push stands on a key edge; flat leaves the face with a strong hairline only.
      { variant: "push", flat: false, className: "k-push" },
      { variant: "push", flat: true, className: "k-raise-strong active:scale-[0.97] motion-reduce:active:scale-100" },
    ],
    defaultVariants: { variant: "default", size: "default", rounded: true, flat: false },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  /** Shows a spinner and swaps the label for `loadingText` (and blocks presses). */
  loading?: boolean;
  loadingText?: ReactNode;
  /** Replace the rendered tag, e.g. `render={<a href="/docs" />}`. */
  render?: RenderProp;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "default", size = "default", rounded = true, flat = false, loading = false, loadingText, render, disabled, children, type, ...props },
  ref,
) {
  const reduced = useReducedMotion();
  const isIcon = typeof size === "string" && size.startsWith("icon");
  const label = loading ? (loadingText ?? (isIcon ? null : children)) : children;
  // Both labels share one grid cell, so the cross-fade never jumps; the gap is the button's own.
  const content = (
    <span className="grid items-center justify-items-center" style={{ gap: "inherit" }}>
      <AnimatePresence initial={false}>
        <motion.span
          key={loading ? "loading" : "idle"}
          className="inline-flex items-center whitespace-nowrap [grid-area:1/1]"
          style={{ gap: "inherit" }}
          initial={reduced ? { opacity: 0 } : { opacity: 0, filter: "blur(4px)", y: 3 }}
          animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, filter: "blur(4px)", y: -3 }}
          transition={{ duration: DUR.base, ease: EASE }}
        >
          {loading && <Spinner size={isIcon ? 16 : 14} aria-hidden />}
          {label}
        </motion.span>
      </AnimatePresence>
    </span>
  );
  return renderElement(render, "button", {
    ref,
    type: render ? undefined : (type ?? "button"),
    "data-slot": "button",
    "data-variant": variant,
    "data-size": size,
    "data-sound": variant === "destructive" ? "destructive" : "tap",
    "aria-busy": loading || undefined,
    disabled: render ? undefined : disabled || loading,
    "aria-disabled": render && (disabled || loading) ? true : undefined,
    className: cn(buttonVariants({ variant, size, rounded, flat }), className),
    ...props,
    children: content,
  });
});
