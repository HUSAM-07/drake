// Empty (Kobra): an empty-state layout with guidance. Six parts you arrange: Empty (the dashed
// box), EmptyHeader, EmptyMedia (an icon tile, or a stack of avatars), EmptyTitle,
// EmptyDescription and EmptyContent (the actions). Use it for "nothing here yet", a search with
// no results, or a failed load with a retry. `bordered={false}` drops the dashed outline when the
// empty state already sits inside a card.
import type { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./_shared";

export interface EmptyProps extends HTMLAttributes<HTMLDivElement> {
  bordered?: boolean;
}

export function Empty({ className, bordered = true, ...props }: EmptyProps) {
  return (
    <div
      data-slot="empty"
      className={cn(
        "mx-auto flex w-full max-w-md min-w-0 flex-col items-center justify-center gap-5 rounded-xl p-6 text-center text-balance sm:p-8",
        bordered && "border border-dashed border-strong",
        className,
      )}
      {...props}
    />
  );
}

export function EmptyHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="empty-header" className={cn("flex max-w-sm min-w-0 flex-col items-center gap-1", className)} {...props} />;
}

const mediaVariants = cva("mb-3 flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0", {
  variants: {
    variant: {
      /** A tone tile holding an icon. */
      icon: "size-10 rounded-lg bg-muted text-foreground [&_svg:not([class*='size-'])]:size-5",
      /** Free-form: avatars overlap with a ring cut from the page colour. */
      default: "-space-x-2 *:rounded-full *:ring-2 *:ring-background",
    },
    tone: {
      neutral: "",
      destructive: "",
    },
  },
  compoundVariants: [{ variant: "icon", tone: "destructive", className: "bg-destructive-subtle text-destructive" }],
  defaultVariants: { variant: "icon", tone: "neutral" },
});

export interface EmptyMediaProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof mediaVariants> {}

export function EmptyMedia({ className, variant, tone, ...props }: EmptyMediaProps) {
  return <div data-slot="empty-media" data-variant={variant ?? "icon"} aria-hidden={variant !== "default" || undefined} className={cn(mediaVariants({ variant, tone }), className)} {...props} />;
}

export function EmptyTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 data-slot="empty-title" className={cn("text-[15px] font-medium tracking-tight break-words text-foreground", className)} {...props} />;
}

export function EmptyDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      data-slot="empty-description"
      className={cn("text-sm/relaxed break-words text-muted-foreground [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-foreground", className)}
      {...props}
    />
  );
}

export function EmptyContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="empty-content" className={cn("flex w-full max-w-sm min-w-0 flex-wrap items-center justify-center gap-2 text-sm", className)} {...props} />;
}
