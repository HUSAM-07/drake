// Popover (Kobra): floating content anchored to a trigger. Radix Popover underneath (collision
// handling, Esc, outside click, focus return); our floating surface: bg-popover with
// shadow-flyout (hairline included), rounded-xl. It grows out of the trigger (scale 0.96 → 1 and a
// fade from Radix's transform origin), instantly under reduced motion. Parts: Popover,
// PopoverTrigger, PopoverContent, PopoverHeader, PopoverTitle, PopoverDescription, PopoverClose,
// and the optional PopoverArrow (which carries the hairline round its point).
import "./styles/overlays.css";
import type { ComponentProps, HTMLAttributes } from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { cn } from "./_shared";

export function Popover({ defaultOpen = false, modal = false, ...props }: ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root data-slot="popover" defaultOpen={defaultOpen} modal={modal} {...props} />;
}

export function PopoverTrigger(props: ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" data-sound="open" {...props} />;
}

export function PopoverAnchor(props: ComponentProps<typeof PopoverPrimitive.Anchor>) {
  return <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />;
}

export function PopoverContent({ className, side = "bottom", align = "center", sideOffset = 8, collisionPadding = 12, arrowPadding = 14, ...props }: ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        side={side}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        arrowPadding={arrowPadding}
        className={cn(
          "k-float relative z-50 flex w-72 max-w-[calc(100vw-1.5rem)] flex-col gap-3 rounded-xl bg-popover p-4 text-sm text-popover-foreground shadow-flyout outline-none",
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}

export function PopoverHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="popover-header" className={cn("flex flex-col gap-0.5", className)} {...props} />;
}

export function PopoverTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 data-slot="popover-title" className={cn("text-sm leading-snug font-medium text-foreground", className)} {...props} />;
}

export function PopoverDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p data-slot="popover-description" className={cn("text-[13px] text-muted-foreground", className)} {...props} />;
}

export function PopoverClose(props: ComponentProps<typeof PopoverPrimitive.Close>) {
  return <PopoverPrimitive.Close data-slot="popover-close" data-sound="close" {...props} />;
}

/**
 * The pointer toward the trigger. Its first pixel row covers the panel's hairline (which sits
 * just outside the panel's edge), so the outline runs round the point without a seam.
 */
export function PopoverArrow({ className, width = 14, height = 8, ...props }: ComponentProps<typeof PopoverPrimitive.Arrow>) {
  return (
    <PopoverPrimitive.Arrow data-slot="popover-arrow" width={width} height={height} asChild {...props}>
      <svg viewBox="0 0 14 8" preserveAspectRatio="none" className={cn("block overflow-visible", className)} aria-hidden>
        <path d="M0 0 H14 V1 L7 8 L0 1 Z" className="fill-popover" />
        <path d="M0 1 L7 8 L14 1" className="fill-none stroke-border" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </svg>
    </PopoverPrimitive.Arrow>
  );
}
