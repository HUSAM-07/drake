// Tooltip (Kobra): a concise label shown on hover or focus. Radix Tooltip underneath, with a
// TooltipProvider so that once one tooltip has shown, moving to the next trigger in a toolbar shows
// its tooltip at once (skip delay) and without the grow animation. An inverted ink surface
// (bg-primary / text-primary-foreground), any side and alignment, an optional arrow and an optional
// shortcut (TooltipShortcut, Kbd chips). Keyboard focus shows it, Esc hides it, and on touch a
// long-press shows it (then it hides on its own). Tooltip works without a provider too: it adds
// one if none is above it. Parts: TooltipProvider, Tooltip, TooltipTrigger, TooltipPortal,
// TooltipContent, TooltipArrow, TooltipShortcut.
import "./styles/overlays.css";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ComponentProps,
  type HTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import { cn, useControllableState } from "./_shared";
import { Kbd, Shortcut } from "./kbd";

const ProviderContext = createContext(false);

export function TooltipProvider({ delayDuration = 500, skipDelayDuration = 400, ...props }: ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <ProviderContext.Provider value={true}>
      <TooltipPrimitive.Provider data-slot="tooltip-provider" delayDuration={delayDuration} skipDelayDuration={skipDelayDuration} {...props} />
    </ProviderContext.Provider>
  );
}

type TouchContextValue = { open: boolean; setOpen: (open: boolean) => void };
const TouchContext = createContext<TouchContextValue | null>(null);

export function Tooltip({ open: openProp, defaultOpen = false, onOpenChange, ...props }: ComponentProps<typeof TooltipPrimitive.Root>) {
  const hasProvider = useContext(ProviderContext);
  const [open, setOpen] = useControllableState({ value: openProp, defaultValue: defaultOpen, onChange: onOpenChange });
  const root = (
    <TouchContext.Provider value={{ open, setOpen }}>
      <TooltipPrimitive.Root data-slot="tooltip" open={open} onOpenChange={setOpen} {...props} />
    </TouchContext.Provider>
  );
  return hasProvider ? root : <TooltipProvider>{root}</TooltipProvider>;
}

const LONG_PRESS = 500; // ms
const TOUCH_HIDE = 1800; // ms the tooltip stays after a long-press

export function TooltipTrigger({ onPointerDown, onPointerMove, onPointerUp, onPointerLeave, onPointerCancel, onClickCapture, onContextMenu, style, ...props }: ComponentProps<typeof TooltipPrimitive.Trigger>) {
  const touch = useContext(TouchContext);
  const timer = useRef<number | undefined>(undefined);
  const hide = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(hide.current);
    },
    [],
  );
  const cancel = () => {
    window.clearTimeout(timer.current);
    start.current = null;
  };

  return (
    <TooltipPrimitive.Trigger
      data-slot="tooltip-trigger"
      style={{ WebkitTouchCallout: "none", ...style }}
      onPointerDown={(e: ReactPointerEvent<HTMLButtonElement>) => {
        onPointerDown?.(e);
        if (e.pointerType !== "touch" || !touch) return;
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          fired.current = true;
          touch.setOpen(true);
          window.clearTimeout(hide.current);
          hide.current = window.setTimeout(() => touch.setOpen(false), TOUCH_HIDE);
        }, LONG_PRESS);
      }}
      onPointerMove={(e: ReactPointerEvent<HTMLButtonElement>) => {
        onPointerMove?.(e);
        const s = start.current;
        if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) cancel();
      }}
      onPointerUp={(e: ReactPointerEvent<HTMLButtonElement>) => {
        onPointerUp?.(e);
        if (e.pointerType === "touch") cancel();
      }}
      onPointerCancel={(e: ReactPointerEvent<HTMLButtonElement>) => {
        onPointerCancel?.(e);
        cancel();
      }}
      onPointerLeave={(e: ReactPointerEvent<HTMLButtonElement>) => {
        onPointerLeave?.(e);
        // A lifted finger "leaves" the trigger; keep a long-pressed tooltip up until it times out.
        if (e.pointerType === "touch") e.preventDefault();
      }}
      onContextMenu={(e: ReactMouseEvent<HTMLButtonElement>) => {
        onContextMenu?.(e);
        // The long-press shows the tooltip, not the system menu.
        if (fired.current || start.current) e.preventDefault();
      }}
      onClickCapture={(e: ReactMouseEvent<HTMLButtonElement>) => {
        onClickCapture?.(e);
        // The finger lifting after a long-press isn't a tap on the button.
        if (fired.current) {
          fired.current = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      {...props}
    />
  );
}

export const TooltipPortal = TooltipPrimitive.Portal;

export interface TooltipContentProps extends ComponentProps<typeof TooltipPrimitive.Content> {
  /** Draw the arrow toward the trigger. */
  arrow?: boolean;
}

export function TooltipContent({ className, side = "top", align = "center", sideOffset = 6, collisionPadding = 8, arrow = false, children, ...props }: TooltipContentProps) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        side={side}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        arrowPadding={8}
        className={cn(
          "k-float z-50 inline-flex max-w-64 items-center gap-2 rounded-lg bg-primary px-2.5 py-1.5 text-xs leading-snug font-medium text-pretty text-primary-foreground shadow-flyout select-none",
          className,
        )}
        {...props}
      >
        {children}
        {arrow && <TooltipArrow />}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

export function TooltipArrow({ className, width = 10, height = 5, ...props }: ComponentProps<typeof TooltipPrimitive.Arrow>) {
  return <TooltipPrimitive.Arrow data-slot="tooltip-arrow" width={width} height={height} className={cn("fill-primary", className)} {...props} />;
}

/** Keyboard keys inside a tooltip, tuned for the ink surface: `keys="mod+S"` or children. */
export function TooltipShortcut({ keys, className, children, ...props }: HTMLAttributes<HTMLSpanElement> & { keys?: string }) {
  const chip = "bg-primary-foreground/15 text-primary-foreground/80 shadow-none";
  return (
    <span data-slot="tooltip-shortcut" className={cn("-mr-1 inline-flex items-center gap-0.5", className)} {...props}>
      {keys ? (
        <Shortcut keys={keys} size="sm" className="gap-0.5 [&_kbd]:bg-primary-foreground/15 [&_kbd]:text-primary-foreground/80 [&_kbd]:shadow-none" />
      ) : (
        <Kbd size="sm" className={chip}>
          {children}
        </Kbd>
      )}
    </span>
  );
}
