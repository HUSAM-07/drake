// Tabs (Kobra): layered content selected by tab, on Radix Tabs (arrow keys and Home/End move
// between tabs, following the reading direction). Two indicators: a `pill` that slides between
// tabs on a tone track (default), or an `underline` under the active tab; `flat` drops the pill's
// raised edge (or the underline's baseline). `icons`: none, active (the icon shows only on the
// selected tab, growing in as it's picked; the default) or all. A tab list too wide for its
// container scrolls sideways with faded edges, and keeps the selected tab in view. Panels fade
// in. Four parts: Tabs, TabsList, TabsTrigger, TabsContent.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { cn, DUR, EASE, morphSpring, useControllableState, useReducedMotion } from "./_shared";

type Indicator = "pill" | "underline";
type Icons = "none" | "active" | "all";
interface Ctx {
  value: string;
  indicator: Indicator;
  flat: boolean;
  icons: Icons;
  layoutId: string;
  disabled: boolean;
}
const TabsCtx = createContext<Ctx>({ value: "", indicator: "pill", flat: false, icons: "active", layoutId: "", disabled: false });

export interface TabsProps extends Omit<ComponentProps<typeof TabsPrimitive.Root>, "value" | "defaultValue" | "onValueChange"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  indicator?: Indicator;
  flat?: boolean;
  icons?: Icons;
  /** Disables every tab. */
  disabled?: boolean;
}

export function Tabs({ value, defaultValue = "", onValueChange, indicator = "pill", flat = false, icons = "active", disabled = false, className, ...props }: TabsProps) {
  const [current, setCurrent] = useControllableState({ value, defaultValue, onChange: onValueChange });
  const layoutId = `tabs-indicator-${useId()}`;
  return (
    <TabsCtx.Provider value={{ value: current, indicator, flat, icons, layoutId, disabled }}>
      <TabsPrimitive.Root
        data-slot="tabs"
        data-indicator={indicator}
        data-disabled={disabled || undefined}
        value={current}
        onValueChange={setCurrent}
        className={cn("group/tabs flex min-w-0 flex-col gap-4", className)}
        {...props}
      />
    </TabsCtx.Provider>
  );
}

export function TabsList({ className, children, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  const { indicator, flat, value } = useContext(TabsCtx);
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  // Which physical edges have tabs past them (RTL scrolls from the right, with negative scrollLeft).
  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === "rtl";
    const x = Math.abs(el.scrollLeft);
    const towardStart = x > 1;
    const towardEnd = x + el.clientWidth < el.scrollWidth - 1;
    const left = rtl ? towardEnd : towardStart;
    const right = rtl ? towardStart : towardEnd;
    setEdges((p) => (p.left === left && p.right === right ? p : { left, right }));
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  // Keep the selected tab in view when the list scrolls.
  useEffect(() => {
    const el = scroller.current;
    const tab = el?.querySelector<HTMLElement>("[data-state=active]");
    if (!el || !tab || el.scrollWidth <= el.clientWidth) return;
    const a = tab.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    if (a.left < b.left + 24 || a.right > b.right - 24) el.scrollBy({ left: a.left + a.width / 2 - (b.left + b.width / 2), behavior: "smooth" });
  }, [value]);

  const { left, right } = edges;
  const mask = `linear-gradient(to right, ${left ? "transparent" : "black"}, black 24px, black calc(100% - 24px), ${right ? "transparent" : "black"})`;
  const style: CSSProperties | undefined = left || right ? { maskImage: mask, WebkitMaskImage: mask } : undefined;

  return (
    <motion.div
      ref={scroller}
      layoutScroll
      onScroll={measure}
      className={cn("max-w-full min-w-0 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", indicator === "pill" ? "w-fit rounded-full" : "w-full")}
      style={style}
    >
      <TabsPrimitive.List
        data-slot="tabs-list"
        className={cn(
          "relative inline-flex min-w-max items-center text-sm",
          indicator === "pill" ? "rounded-full bg-muted p-1" : cn("gap-1", !flat && "w-full after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-border"),
          className,
        )}
        {...props}
      >
        {children}
      </TabsPrimitive.List>
    </motion.div>
  );
}

export interface TabsTriggerProps extends ComponentProps<typeof TabsPrimitive.Trigger> {
  icon?: ReactNode;
}

export function TabsTrigger({ className, value, icon, disabled, children, ...props }: TabsTriggerProps) {
  const ctx = useContext(TabsCtx);
  const reduced = useReducedMotion();
  const active = ctx.value === value;
  const showIcon = icon && (ctx.icons === "all" || (ctx.icons === "active" && active));
  const pill = ctx.indicator === "pill";
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      data-sound="select"
      value={value}
      disabled={disabled || ctx.disabled}
      className={cn(
        "relative flex shrink-0 cursor-pointer items-center rounded-full font-medium whitespace-nowrap text-muted-foreground outline-none transition-[color,transform] duration-150",
        "hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30 data-[state=active]:text-foreground disabled:pointer-events-none disabled:opacity-40",
        "active:not-data-[state=active]:scale-[0.96] motion-reduce:active:scale-100",
        pill ? "h-8 px-3.5" : "h-9 rounded-md px-2.5 focus-visible:ring-inset",
        className,
      )}
      {...props}
    >
      {active && (
        <motion.span
          layoutId={ctx.layoutId}
          aria-hidden
          transition={reduced ? { duration: 0 } : morphSpring}
          className={cn(
            "absolute",
            pill ? cn("inset-0 rounded-full bg-background", !ctx.flat && "k-raise") : "inset-x-1.5 bottom-0 z-[2] h-0.5 rounded-full bg-foreground",
          )}
        />
      )}
      <span className="relative z-[1] flex items-center">
        <AnimatePresence initial={false}>
          {showIcon && (
            <motion.span
              key="icon"
              aria-hidden
              className="flex overflow-hidden"
              initial={reduced ? { opacity: 0 } : { width: 0, opacity: 0 }}
              animate={reduced ? { opacity: 1 } : { width: "auto", opacity: 1 }}
              exit={reduced ? { opacity: 0 } : { width: 0, opacity: 0 }}
              transition={{ duration: reduced ? 0 : DUR.base, ease: EASE }}
            >
              <span className="flex pe-1.5 [&_svg]:size-4">{icon}</span>
            </motion.span>
          )}
        </AnimatePresence>
        {children}
      </span>
    </TabsPrimitive.Trigger>
  );
}

export function TabsContent({ className, children, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  const reduced = useReducedMotion();
  return (
    <TabsPrimitive.Content data-slot="tabs-content" className={cn("min-w-0 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/25", className)} {...props}>
      <motion.div initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.base, ease: EASE }}>
        {children}
      </motion.div>
    </TabsPrimitive.Content>
  );
}
