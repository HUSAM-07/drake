// Separator (Kobra): a visual divider between content, on Radix Separator. Horizontal or
// vertical; `decorative` (the default) hides it from assistive tech, `decorative={false}` makes it
// a semantic role="separator" with its orientation. Give it `label` (or children) for a rule with
// centred text ("or", a date), which reads as one separator to screen readers.
import type { ComponentProps, ReactNode } from "react";
import { Separator as SeparatorPrimitive } from "radix-ui";
import { cn } from "./_shared";

export interface SeparatorProps extends ComponentProps<typeof SeparatorPrimitive.Root> {
  /** Centred text between two rules (horizontal only). */
  label?: ReactNode;
}

export function Separator({ className, orientation = "horizontal", decorative = true, label, children, ...props }: SeparatorProps) {
  const text = label ?? children;
  if (text && orientation === "horizontal") {
    return (
      <div
        data-slot="separator"
        data-orientation="horizontal"
        role={decorative ? "none" : "separator"}
        aria-orientation={decorative ? undefined : "horizontal"}
        aria-label={!decorative && typeof text === "string" ? text : undefined}
        className={cn("flex w-full min-w-0 items-center gap-3 text-xs text-muted-foreground", className)}
        {...(props as ComponentProps<"div">)}
      >
        <span aria-hidden className="h-px min-w-4 flex-1 bg-border" />
        <span className="max-w-[70%] shrink-0 truncate">{text}</span>
        <span aria-hidden className="h-px min-w-4 flex-1 bg-border" />
      </div>
    );
  }
  return (
    <SeparatorPrimitive.Root
      data-slot="separator"
      orientation={orientation}
      decorative={decorative}
      className={cn("shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch", className)}
      {...props}
    />
  );
}
