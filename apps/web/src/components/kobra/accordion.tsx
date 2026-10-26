// Accordion (Kobra): vertically stacked disclosure sections, on Radix Accordion (arrow keys,
// Home/End between headers, Enter/Space to toggle). Two looks: `primary`, hairline-separated rows
// whose chevron folds into an × when open, and `secondary`, each item its own rounded card with a
// + that turns into an ×. One open at a time by default, or several with `multiple`. The value is
// always an array of open item values (Kobra's value / defaultValue / onValueChange). Panels
// animate their height and fade their text; under reduced motion they just appear.
import { createContext, useContext, type ComponentProps } from "react";
import { Accordion as AccordionPrimitive } from "radix-ui";
import { motion } from "motion/react";
import { Plus } from "@/components/icons-kobra";
import { cn, DUR, EASE, useControllableState, useReducedMotion } from "./_shared";

type Variant = "primary" | "secondary";
const RootCtx = createContext<{ variant: Variant; open: string[] }>({ variant: "primary", open: [] });
const ItemCtx = createContext<string>("");

export interface AccordionProps extends Omit<ComponentProps<"div">, "defaultValue" | "dir"> {
  variant?: Variant;
  /** Allow several items open at once. */
  multiple?: boolean;
  value?: string[];
  defaultValue?: string[];
  onValueChange?: (value: string[]) => void;
  disabled?: boolean;
  dir?: "ltr" | "rtl";
  orientation?: "vertical" | "horizontal";
}

export function Accordion({ variant = "primary", multiple = false, value, defaultValue = [], onValueChange, disabled = false, className, children, ...props }: AccordionProps) {
  const [open, setOpen] = useControllableState<string[]>({ value, defaultValue, onChange: onValueChange });
  const classes = cn("flex w-full flex-col", variant === "secondary" && "gap-2", className);
  return (
    <RootCtx.Provider value={{ variant, open }}>
      {multiple ? (
        <AccordionPrimitive.Root data-slot="accordion" data-variant={variant} type="multiple" value={open} onValueChange={setOpen} disabled={disabled} className={classes} {...props}>
          {children}
        </AccordionPrimitive.Root>
      ) : (
        <AccordionPrimitive.Root
          data-slot="accordion"
          data-variant={variant}
          type="single"
          collapsible
          value={open[0] ?? ""}
          onValueChange={(v) => setOpen(v ? [v] : [])}
          disabled={disabled}
          className={classes}
          {...props}
        >
          {children}
        </AccordionPrimitive.Root>
      )}
    </RootCtx.Provider>
  );
}

export function AccordionItem({ className, value, ...props }: ComponentProps<typeof AccordionPrimitive.Item>) {
  const { variant } = useContext(RootCtx);
  return (
    <ItemCtx.Provider value={value}>
      <AccordionPrimitive.Item
        data-slot="accordion-item"
        value={value}
        className={cn(
          "overflow-hidden",
          variant === "primary" ? "border-t border-border first:border-t-0" : "rounded-xl bg-elevated k-raise",
          className,
        )}
        {...props}
      />
    </ItemCtx.Provider>
  );
}

/** The chevron (two strokes meeting below) that folds into an × (the same strokes crossed). */
function ChevronX({ open }: { open: boolean }) {
  const reduced = useReducedMotion();
  const t = { duration: reduced ? 0 : DUR.slow, ease: EASE };
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" className="size-[18px] shrink-0">
      <motion.path initial={false} animate={{ d: open ? "M 6 6 L 18 18" : "M 6 9 L 12 15" }} transition={t} />
      <motion.path initial={false} animate={{ d: open ? "M 18 6 L 6 18" : "M 18 9 L 12 15" }} transition={t} />
    </svg>
  );
}

export function AccordionTrigger({ className, children, ...props }: ComponentProps<typeof AccordionPrimitive.Trigger>) {
  const { variant, open } = useContext(RootCtx);
  const isOpen = open.includes(useContext(ItemCtx));
  return (
    <AccordionPrimitive.Header className="flex">
      <AccordionPrimitive.Trigger
        data-slot="accordion-trigger"
        data-sound={isOpen ? "close" : "open"}
        className={cn(
          "group/accordion-trigger relative flex w-full flex-1 items-center justify-between gap-4 text-start font-medium text-foreground outline-none transition-[color,box-shadow] duration-150",
          "focus-visible:ring-3 focus-visible:ring-ring/25 disabled:pointer-events-none disabled:opacity-45",
          variant === "primary" ? "rounded-sm py-4 text-[15px] leading-6" : "rounded-xl px-4 py-3.5 text-sm",
          className,
        )}
        {...props}
      >
        <span className="min-w-0 text-pretty break-words">{children}</span>
        <span className="flex shrink-0 text-muted-foreground transition-colors duration-150 group-hover/accordion-trigger:text-foreground">
          {variant === "primary" ? (
            <ChevronX open={isOpen} />
          ) : (
            <Plus className="size-4 transition-transform duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-data-[state=open]/accordion-trigger:rotate-45 motion-reduce:transition-none" />
          )}
        </span>
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  );
}

export function AccordionContent({ className, children, ...props }: ComponentProps<typeof AccordionPrimitive.Content>) {
  const { variant } = useContext(RootCtx);
  return (
    <AccordionPrimitive.Content
      data-slot="accordion-content"
      className={cn(
        "group/accordion-content overflow-hidden duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        "data-[state=open]:animate-accordion-down data-[state=closed]:animate-accordion-up motion-reduce:animate-none",
      )}
      {...props}
    >
      <div
        className={cn(
          "leading-relaxed text-pretty text-muted-foreground duration-300 [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-3 [&_p:not(:last-child)]:mb-3",
          "group-data-[state=open]/accordion-content:animate-in group-data-[state=open]/accordion-content:fade-in-0",
          "group-data-[state=closed]/accordion-content:animate-out group-data-[state=closed]/accordion-content:fade-out-0",
          variant === "primary" ? "pe-8 pb-5 text-[15px]" : "px-4 pb-4 text-sm",
          className,
        )}
      >
        {children}
      </div>
    </AccordionPrimitive.Content>
  );
}
