// Scroll Area (Kobra): a custom cross-browser scroll container, on Radix ScrollArea. Native
// scrolling (wheel, touch, keyboard once focused) with a thin overlay scrollbar that shows on
// hover and while scrolling. `orientation` picks vertical, horizontal or both; `fade` masks the
// edges that have more content beyond them, so a cut-off row reads as "keep going". Two parts:
// ScrollArea and ScrollBar.
import { useCallback, useEffect, useRef, useState, type ComponentProps, type CSSProperties } from "react";
import { ScrollArea as ScrollAreaPrimitive } from "radix-ui";
import { cn } from "./_shared";

type Orientation = "vertical" | "horizontal" | "both";

export interface ScrollAreaProps extends ComponentProps<typeof ScrollAreaPrimitive.Root> {
  orientation?: Orientation;
  /** Fade the edges that have more content past them. */
  fade?: boolean;
  /** Label for the scrollable region (it is focusable, so keyboard users can scroll it). */
  label?: string;
  viewportClassName?: string;
}

const FADE = 24;

export function ScrollArea({ className, children, orientation = "vertical", fade = false, type = "hover", label, viewportClassName, ...props }: ScrollAreaProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false, left: false, right: false });

  const measure = useCallback(() => {
    const el = viewport.current;
    if (!el || !fade) return;
    // Physical edges: RTL starts at the right, with a negative scrollLeft.
    const rtl = getComputedStyle(el).direction === "rtl";
    const x = Math.abs(el.scrollLeft);
    const towardStart = x > 1;
    const towardEnd = x + el.clientWidth < el.scrollWidth - 1;
    const next = {
      top: el.scrollTop > 1,
      bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 1,
      left: rtl ? towardEnd : towardStart,
      right: rtl ? towardStart : towardEnd,
    };
    setEdges((prev) => (prev.top === next.top && prev.bottom === next.bottom && prev.left === next.left && prev.right === next.right ? prev : next));
  }, [fade]);

  useEffect(() => {
    const el = viewport.current;
    if (!el || !fade) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [fade, measure]);

  const vertical = orientation !== "horizontal";
  const horizontal = orientation !== "vertical";
  let mask: CSSProperties | undefined;
  if (fade) {
    const layers: string[] = [];
    if (vertical) layers.push(`linear-gradient(to bottom, ${edges.top ? "transparent" : "black"}, black ${FADE}px, black calc(100% - ${FADE}px), ${edges.bottom ? "transparent" : "black"})`);
    if (horizontal) layers.push(`linear-gradient(to right, ${edges.left ? "transparent" : "black"}, black ${FADE}px, black calc(100% - ${FADE}px), ${edges.right ? "transparent" : "black"})`);
    mask = { maskImage: layers.join(", "), WebkitMaskImage: layers.join(", "), maskComposite: "intersect", WebkitMaskComposite: "source-in" };
  }

  return (
    <ScrollAreaPrimitive.Root data-slot="scroll-area" type={type} className={cn("relative overflow-hidden", className)} {...props}>
      <ScrollAreaPrimitive.Viewport
        ref={viewport}
        data-slot="scroll-area-viewport"
        tabIndex={0}
        role="region"
        aria-label={label}
        onScroll={fade ? measure : undefined}
        className={cn("size-full rounded-[inherit] outline-none transition-shadow duration-150 focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:ring-inset", viewportClassName)}
        style={mask}
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      {vertical && <ScrollBar orientation="vertical" />}
      {horizontal && <ScrollBar orientation="horizontal" />}
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  );
}

export function ScrollBar({ className, orientation = "vertical", ...props }: ComponentProps<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>) {
  return (
    <ScrollAreaPrimitive.ScrollAreaScrollbar
      data-slot="scroll-area-scrollbar"
      orientation={orientation}
      className={cn(
        "z-10 flex touch-none p-0.5 transition-opacity duration-150 select-none data-[state=hidden]:opacity-0 data-[state=visible]:opacity-100",
        orientation === "vertical" ? "h-full w-2" : "h-2 flex-col",
        className,
      )}
      {...props}
    >
      <ScrollAreaPrimitive.ScrollAreaThumb data-slot="scroll-area-thumb" className="relative flex-1 rounded-full bg-strong transition-colors duration-150 hover:bg-tertiary" />
    </ScrollAreaPrimitive.ScrollAreaScrollbar>
  );
}
