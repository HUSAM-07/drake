// Breadcrumb (Kobra): a hierarchical navigation trail. Seven parts: Breadcrumb (<nav>, picks the
// `separator`: chevron or slash), BreadcrumbList (<ol>), BreadcrumbItem (<li>), BreadcrumbLink (<a>,
// or any element through `render`, e.g. a router Link), BreadcrumbPage (the current page,
// aria-current), BreadcrumbSeparator and BreadcrumbEllipsis, which, given `items`, opens a menu of
// the collapsed pages. Chevrons mirror in RTL. Long page names truncate with a title.
import { createContext, useContext, type ComponentProps, type ReactNode } from "react";
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";
import { ChevronRight, MoreHorizontal } from "@/components/icons-kobra";
import { cn, renderElement, type RenderProp } from "./_shared";
import { menuItemClass, menuSurfaceClass } from "./menubar";

type SeparatorKind = "chevron" | "slash";
const SepCtx = createContext<SeparatorKind>("chevron");

export interface BreadcrumbProps extends ComponentProps<"nav"> {
  separator?: SeparatorKind;
}

export function Breadcrumb({ separator = "chevron", "aria-label": label = "Breadcrumb", ...props }: BreadcrumbProps) {
  return (
    <SepCtx.Provider value={separator}>
      <nav data-slot="breadcrumb" data-separator={separator} aria-label={label} {...props} />
    </SepCtx.Provider>
  );
}

export function BreadcrumbList({ className, ...props }: ComponentProps<"ol">) {
  return <ol data-slot="breadcrumb-list" className={cn("flex min-w-0 flex-wrap items-center gap-1.5 text-sm break-words text-muted-foreground", className)} {...props} />;
}

export function BreadcrumbItem({ className, ...props }: ComponentProps<"li">) {
  return <li data-slot="breadcrumb-item" className={cn("inline-flex min-w-0 items-center gap-1", className)} {...props} />;
}

export interface BreadcrumbLinkProps extends ComponentProps<"a"> {
  render?: RenderProp;
}

export function BreadcrumbLink({ className, render, ...props }: BreadcrumbLinkProps) {
  return renderElement(render, "a", {
    "data-slot": "breadcrumb-link",
    className: cn("truncate rounded-sm outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30", className),
    ...props,
  });
}

export function BreadcrumbPage({ className, children, title, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="breadcrumb-page"
      role="link"
      aria-disabled="true"
      aria-current="page"
      title={title ?? (typeof children === "string" ? children : undefined)}
      className={cn("truncate font-normal text-foreground", className)}
      {...props}
    >
      {children}
    </span>
  );
}

export function BreadcrumbSeparator({ className, children, ...props }: ComponentProps<"li">) {
  const kind = useContext(SepCtx);
  return (
    <li data-slot="breadcrumb-separator" role="presentation" aria-hidden="true" className={cn("flex shrink-0 items-center text-tertiary [&>svg]:size-3.5", className)} {...props}>
      {children ?? (kind === "slash" ? <span className="px-0.5 text-[13px]">/</span> : <ChevronRight weight="bold" className="rtl:-scale-x-100" />)}
    </li>
  );
}

export interface BreadcrumbEllipsisItem {
  label: ReactNode;
  href?: string;
  onSelect?: () => void;
}

export interface BreadcrumbEllipsisProps extends ComponentProps<"span"> {
  /** The collapsed pages. With items, the ellipsis is a button that opens a menu of them. */
  items?: BreadcrumbEllipsisItem[];
}

export function BreadcrumbEllipsis({ className, items, ...props }: BreadcrumbEllipsisProps) {
  const dots = (
    <span data-slot="breadcrumb-ellipsis" role="presentation" aria-hidden="true" className={cn("flex size-5 items-center justify-center [&>svg]:size-4", className)} {...props}>
      <MoreHorizontal weight="bold" />
    </span>
  );
  if (!items?.length) {
    return (
      <>
        {dots}
        <span className="sr-only">More</span>
      </>
    );
  }
  return (
    <DropdownMenuPrimitive.Root>
      <DropdownMenuPrimitive.Trigger
        aria-label="Show collapsed pages"
        data-sound="open"
        className="-mx-1 flex items-center rounded-md px-1 text-muted-foreground outline-none transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30 data-[state=open]:bg-accent data-[state=open]:text-foreground"
      >
        {dots}
      </DropdownMenuPrimitive.Trigger>
      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content align="start" sideOffset={6} collisionPadding={8} className={cn(menuSurfaceClass, "min-w-40 origin-(--radix-dropdown-menu-content-transform-origin)")}>
          {items.map((item, i) =>
            item.href ? (
              <DropdownMenuPrimitive.Item key={i} asChild onSelect={item.onSelect} className={menuItemClass} data-sound="select">
                <a href={item.href}>{item.label}</a>
              </DropdownMenuPrimitive.Item>
            ) : (
              <DropdownMenuPrimitive.Item key={i} onSelect={item.onSelect} className={menuItemClass} data-sound="select">
                {item.label}
              </DropdownMenuPrimitive.Item>
            ),
          )}
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  );
}
