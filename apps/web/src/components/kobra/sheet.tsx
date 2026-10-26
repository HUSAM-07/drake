// Sheet (Kobra): a dialog that enters from an edge. Radix Dialog underneath (Esc, focus trap,
// focus return, aria), drawn as a floating rounded-2xl panel inset from the screen edge on
// `side` top / right (default) / bottom / left, in four sizes. Header (title + description),
// a body that scrolls on its own, and a footer that stays put. On phones the left and right
// sheets take nearly the full width. Slides in from its edge; instant under reduced motion.
// Parts: Sheet, SheetTrigger, SheetContent, SheetHeader, SheetTitle, SheetDescription,
// SheetBody, SheetFooter, SheetClose.
import "./styles/overlays.css";
import type { ComponentProps, HTMLAttributes } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { cva } from "class-variance-authority";
import { X } from "@/components/icons-kobra";
import { cn } from "./_shared";

export interface SheetProps extends ComponentProps<typeof DialogPrimitive.Root> {
  /** Blocks the page behind and traps focus (default). Off: no backdrop, the page stays usable. */
  modal?: boolean;
}

export function Sheet({ modal = true, defaultOpen = false, ...props }: SheetProps) {
  return <DialogPrimitive.Root data-slot="sheet" modal={modal} defaultOpen={defaultOpen} {...props} />;
}

export function SheetTrigger(props: ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="sheet-trigger" data-sound="open" {...props} />;
}

export function SheetClose(props: ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="sheet-close" data-sound="close" {...props} />;
}

export type SheetSide = "top" | "right" | "bottom" | "left";
export type SheetSize = "sm" | "default" | "lg" | "xl" | "full";

const sheetVariants = cva(
  "k-sheet fixed z-50 flex flex-col overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-flyout outline-none",
  {
    variants: {
      side: {
        right: "inset-y-2 right-2 w-[calc(100%-1rem)]",
        left: "inset-y-2 left-2 w-[calc(100%-1rem)]",
        top: "inset-x-2 top-2",
        bottom: "inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))]",
      },
      size: { sm: "", default: "", lg: "", xl: "", full: "" },
    },
    compoundVariants: [
      { side: ["left", "right"], size: "sm", className: "sm:max-w-xs" },
      { side: ["left", "right"], size: "default", className: "sm:max-w-sm" },
      { side: ["left", "right"], size: "lg", className: "sm:max-w-lg" },
      { side: ["left", "right"], size: "xl", className: "sm:max-w-2xl" },
      { side: ["top", "bottom"], size: "sm", className: "max-h-[35dvh]" },
      { side: ["top", "bottom"], size: "default", className: "max-h-[50dvh]" },
      { side: ["top", "bottom"], size: "lg", className: "max-h-[70dvh]" },
      { side: ["top", "bottom"], size: "xl", className: "max-h-[85dvh]" },
      { side: ["top", "bottom"], size: "full", className: "h-[calc(100dvh-1rem)]" },
    ],
    defaultVariants: { side: "right", size: "default" },
  },
);

export interface SheetContentProps extends ComponentProps<typeof DialogPrimitive.Content> {
  side?: SheetSide;
  size?: SheetSize;
  /** The ✕ in the corner (on by default). */
  showCloseButton?: boolean;
}

export function SheetContent({ side = "right", size = "default", showCloseButton = true, className, children, ...props }: SheetContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay data-slot="sheet-overlay" className="k-overlay fixed inset-0 z-50 bg-overlay" />
      <DialogPrimitive.Content
        data-slot="sheet-content"
        data-side={side}
        data-size={size}
        className={cn(sheetVariants({ side, size }), className)}
        {...props}
      >
        {children}
        {showCloseButton && (
          <SheetClose
            aria-label="Close"
            className="absolute top-3.5 right-3.5 inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
          >
            <X size={16} weight="bold" />
          </SheetClose>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function SheetHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="sheet-header" className={cn("flex shrink-0 flex-col gap-1 px-5 pt-5 pb-3 pr-14", className)} {...props} />;
}

export function SheetTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title data-slot="sheet-title" className={cn("text-base leading-snug font-medium text-foreground", className)} {...props} />;
}

export function SheetDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description data-slot="sheet-description" className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

/** The scrolling middle. */
export function SheetBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="sheet-body" className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-2", className)} {...props} />;
}

export function SheetFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex shrink-0 flex-col-reverse gap-2 border-t border-border-faint px-5 py-4 sm:flex-row sm:justify-end", className)}
      {...props}
    />
  );
}
