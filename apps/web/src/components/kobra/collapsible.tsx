// Collapsible (Kobra): an expandable content region, on Radix Collapsible. Three parts:
// Collapsible (open / defaultOpen / onOpenChange, disabled), CollapsibleTrigger (any element via
// asChild, e.g. an icon button) and CollapsibleContent, which animates its height and fades its
// children in, one after another, when they carry `data-collapsible-row` (a short stagger set with
// rowDelay(i)). Under reduced motion it opens and closes without movement.
import type { ComponentProps, CSSProperties } from "react";
import { Collapsible as CollapsiblePrimitive } from "radix-ui";
import { cn } from "./_shared";

export function Collapsible({ className, ...props }: ComponentProps<typeof CollapsiblePrimitive.Root>) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" className={cn("min-w-0", className)} {...props} />;
}

export function CollapsibleTrigger({ className, ...props }: ComponentProps<typeof CollapsiblePrimitive.Trigger>) {
  return (
    <CollapsiblePrimitive.Trigger
      data-slot="collapsible-trigger"
      data-sound="open"
      className={cn("outline-none focus-visible:ring-3 focus-visible:ring-ring/25 disabled:pointer-events-none disabled:opacity-45", className)}
      {...props}
    />
  );
}

export function CollapsibleContent({ className, children, ...props }: ComponentProps<typeof CollapsiblePrimitive.Content>) {
  return (
    <CollapsiblePrimitive.Content
      data-slot="collapsible-content"
      className={cn(
        "group/collapsible overflow-hidden duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        "data-[state=open]:animate-collapsible-down data-[state=closed]:animate-collapsible-up motion-reduce:animate-none",
        // Rows fade and rise in with a stagger; on close the height animation hides them.
        "[&_[data-collapsible-row]]:duration-300 [&_[data-collapsible-row]]:fill-mode-both",
        "data-[state=open]:[&_[data-collapsible-row]]:animate-in data-[state=open]:[&_[data-collapsible-row]]:fade-in-0 data-[state=open]:[&_[data-collapsible-row]]:slide-in-from-top-1",
        "motion-reduce:[&_[data-collapsible-row]]:slide-in-from-top-0",
        className,
      )}
      {...props}
    >
      {children}
    </CollapsiblePrimitive.Content>
  );
}

/** Style for a staggered row inside CollapsibleContent: `<div data-collapsible-row style={rowDelay(1)}>`. */
export function rowDelay(index: number): CSSProperties {
  return { animationDelay: `${index * 50}ms` };
}
