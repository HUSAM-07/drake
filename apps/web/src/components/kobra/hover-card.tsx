// Hover Card (Kobra): rich content revealed on hover, for sighted pointer users previewing a link
// (a profile, a repo, a page). Radix HoverCard underneath: opens after `openDelay`, stays while
// the pointer travels into the card, closes after `closeDelay`, and also opens when the trigger
// gets keyboard focus. Touch has no hover, so a tap on the trigger toggles the card instead.
// Floating surface: bg-popover + shadow-flyout, rounded-xl, growing out of the trigger (instant
// under reduced motion). Parts: HoverCard, HoverCardTrigger, HoverCardContent.
import "./styles/overlays.css";
import { createContext, useContext, type ComponentProps, type PointerEvent as ReactPointerEvent } from "react";
import { HoverCard as HoverCardPrimitive } from "radix-ui";
import { cn, useControllableState } from "./_shared";

const ToggleContext = createContext<{ open: boolean; setOpen: (open: boolean) => void } | null>(null);

export interface HoverCardProps extends ComponentProps<typeof HoverCardPrimitive.Root> {
  /** ms before it opens on hover (default 400). */
  openDelay?: number;
  /** ms before it closes once the pointer leaves (default 200). */
  closeDelay?: number;
}

export function HoverCard({ open: openProp, defaultOpen = false, onOpenChange, openDelay = 400, closeDelay = 200, ...props }: HoverCardProps) {
  const [open, setOpen] = useControllableState({ value: openProp, defaultValue: defaultOpen, onChange: onOpenChange });
  return (
    <ToggleContext.Provider value={{ open, setOpen }}>
      <HoverCardPrimitive.Root data-slot="hover-card" open={open} onOpenChange={setOpen} openDelay={openDelay} closeDelay={closeDelay} {...props} />
    </ToggleContext.Provider>
  );
}

export function HoverCardTrigger({ onPointerDown, ...props }: ComponentProps<typeof HoverCardPrimitive.Trigger>) {
  const toggle = useContext(ToggleContext);
  return (
    <HoverCardPrimitive.Trigger
      data-slot="hover-card-trigger"
      onPointerDown={(e: ReactPointerEvent<HTMLAnchorElement>) => {
        onPointerDown?.(e);
        if (e.pointerType === "touch" && toggle) toggle.setOpen(!toggle.open);
      }}
      {...props}
    />
  );
}

export function HoverCardContent({ className, side = "bottom", align = "center", sideOffset = 8, collisionPadding = 12, ...props }: ComponentProps<typeof HoverCardPrimitive.Content>) {
  return (
    <HoverCardPrimitive.Portal>
      <HoverCardPrimitive.Content
        data-slot="hover-card-content"
        side={side}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn("k-float relative z-50 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl bg-popover p-4 text-sm text-popover-foreground shadow-flyout outline-none", className)}
        {...props}
      />
    </HoverCardPrimitive.Portal>
  );
}
