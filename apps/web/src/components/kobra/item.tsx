// Item (Kobra): a flexible row for lists and settings. Media (an icon tile, an image or an
// avatar), a title and description, actions on the right, and an optional header and footer row.
// Variants default (no frame) / outline (hairline) / muted (tone fill); sizes default / sm; and
// `render` to make the whole row a link or a button. ItemGroup stacks items as a list, with
// ItemSeparator hairlines between them. Ten parts: Item, ItemMedia, ItemContent, ItemTitle,
// ItemDescription, ItemActions, ItemHeader, ItemFooter, ItemGroup, ItemSeparator.
import { createContext, forwardRef, useContext, type HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn, renderElement, type RenderProp } from "./_shared";

const GroupContext = createContext(false);

/* ---------------------------------------------------------------- group */

export function ItemGroup({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <GroupContext.Provider value>
      <div role="list" data-slot="item-group" className={cn("group/item-group flex min-w-0 flex-col gap-3 has-data-[size=sm]:gap-2", className)} {...props} />
    </GroupContext.Provider>
  );
}

export function ItemSeparator({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div role="separator" aria-orientation="horizontal" data-slot="item-separator" className={cn("-my-1.5 h-px shrink-0 bg-border-faint", className)} {...props} />;
}

/* ---------------------------------------------------------------- item */

export const itemVariants = cva(
  [
    "group/item flex w-full min-w-0 flex-wrap items-center rounded-lg border text-sm text-foreground outline-none",
    "transition-[background-color,border-color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
    "focus-visible:ring-3 focus-visible:ring-ring/25",
    "[&:is(a,button)]:cursor-pointer [&:is(a,button)]:text-start [&:is(a,button)]:hover:bg-accent",
  ],
  {
    variants: {
      variant: {
        default: "border-transparent bg-transparent",
        outline: "border-border bg-transparent",
        muted: "border-transparent bg-muted [&:is(a,button)]:hover:bg-secondary",
      },
      size: {
        default: "gap-3 px-3.5 py-3",
        sm: "gap-2.5 px-3 py-2",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ItemProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof itemVariants> {
  /** Draw another element: `render={<a href="/settings" />}` makes the whole row a link. */
  render?: RenderProp;
}

export const Item = forwardRef<HTMLDivElement, ItemProps>(function Item({ className, variant = "default", size = "default", render, ...props }, ref) {
  const inGroup = useContext(GroupContext);
  return renderElement(render, "div", {
    ref,
    role: inGroup && !render ? "listitem" : undefined,
    "data-slot": "item",
    "data-variant": variant,
    "data-size": size,
    "data-sound": render ? "select" : undefined,
    className: cn(itemVariants({ variant, size }), className),
    ...props,
  });
});

/* ---------------------------------------------------------------- media */

const mediaVariants = cva("flex shrink-0 items-center justify-center gap-2 overflow-hidden [&_svg]:pointer-events-none", {
  variants: {
    variant: {
      default: "bg-transparent [&_svg:not([class*='size-'])]:size-5 text-muted-foreground",
      icon: "size-9 rounded-md bg-muted text-foreground k-raise [&_svg:not([class*='size-'])]:size-4 group-data-[size=sm]/item:size-8",
      image: "size-10 rounded-md bg-muted group-data-[size=sm]/item:size-8 [&_img]:size-full [&_img]:object-cover",
      avatar: "size-9 rounded-full bg-muted text-xs font-medium text-muted-foreground group-data-[size=sm]/item:size-7 [&_img]:size-full [&_img]:object-cover",
    },
  },
  defaultVariants: { variant: "default" },
});

export interface ItemMediaProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof mediaVariants> {}

export function ItemMedia({ className, variant = "default", ...props }: ItemMediaProps) {
  return <div data-slot="item-media" data-variant={variant} className={cn(mediaVariants({ variant }), className)} {...props} />;
}

/* ---------------------------------------------------------------- text */

export function ItemContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="item-content" className={cn("flex min-w-0 flex-1 flex-col gap-0.5", className)} {...props} />;
}

export function ItemTitle({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="item-title" className={cn("min-w-0 truncate leading-snug font-medium [&>[data-slot=badge]]:ms-1.5 [&>[data-slot=badge]]:align-[1px]", className)} {...props} />;
}

export function ItemDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      data-slot="item-description"
      className={cn(
        "line-clamp-2 text-[13px] leading-normal text-muted-foreground [overflow-wrap:anywhere] group-data-[size=sm]/item:line-clamp-1 [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

/* ---------------------------------------------------------------- actions, header, footer */

export function ItemActions({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="item-actions" className={cn("flex shrink-0 items-center gap-1.5", className)} {...props} />;
}

export function ItemHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="item-header" className={cn("flex basis-full items-center justify-between gap-2", className)} {...props} />;
}

export function ItemFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="item-footer" className={cn("flex basis-full items-center justify-between gap-2 text-xs text-muted-foreground", className)} {...props} />;
}
