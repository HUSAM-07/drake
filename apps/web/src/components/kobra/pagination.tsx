// Pagination (Kobra): controls for moving through pages. Seven parts: Pagination (<nav>),
// PaginationContent (<ul>), PaginationItem (<li>), PaginationLink (<a> or any element via
// `render`; `isActive` marks the current page, and a raised face slides to it as the page
// changes), PaginationPrevious / PaginationNext (their labels hide on phones, chevrons mirror in
// RTL; `disabled` at the ends) and PaginationEllipsis ("More pages"). paginationRange() builds the
// usual window: first, last, and the pages around the current one, with gaps between.
import { createContext, useContext, useId, type ComponentProps } from "react";
import { motion } from "motion/react";
import { CaretLeft, ChevronRight, MoreHorizontal } from "@/components/icons-kobra";
import { cn, morphSpring, renderElement, useReducedMotion, type RenderProp } from "./_shared";

const PageCtx = createContext("");

export function Pagination({ className, "aria-label": label = "Pagination", ...props }: ComponentProps<"nav">) {
  return <nav data-slot="pagination" aria-label={label} className={cn("mx-auto flex w-full min-w-0 justify-center", className)} {...props} />;
}

export function PaginationContent({ className, ...props }: ComponentProps<"ul">) {
  const id = useId();
  return (
    <PageCtx.Provider value={`pagination-active-${id}`}>
      <ul data-slot="pagination-content" className={cn("relative flex items-center gap-0.5", className)} {...props} />
    </PageCtx.Provider>
  );
}

export function PaginationItem(props: ComponentProps<"li">) {
  return <li data-slot="pagination-item" {...props} />;
}

const linkBase = cn(
  "relative isolate inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-sm font-medium whitespace-nowrap tabular-nums text-muted-foreground outline-none select-none",
  "transition-[color,background-color,transform] duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25",
  "active:scale-[0.97] motion-reduce:active:scale-100 aria-disabled:pointer-events-none aria-disabled:opacity-40 [&_svg]:size-3.5 [&_svg]:shrink-0",
);

export interface PaginationLinkProps extends ComponentProps<"a"> {
  isActive?: boolean;
  disabled?: boolean;
  render?: RenderProp;
}

export function PaginationLink({ className, isActive = false, disabled = false, render, children, ...props }: PaginationLinkProps) {
  const layoutId = useContext(PageCtx);
  const reduced = useReducedMotion();
  return renderElement(render, "a", {
    "data-slot": "pagination-link",
    "data-active": isActive,
    "data-sound": "select",
    "aria-current": isActive ? "page" : undefined,
    "aria-disabled": disabled || undefined,
    tabIndex: disabled ? -1 : undefined,
    className: cn(linkBase, isActive && "text-foreground hover:bg-transparent", className),
    ...props,
    children: (
      <>
        {isActive && (
          <motion.span
            aria-hidden
            layoutId={layoutId || undefined}
            transition={reduced ? { duration: 0 } : morphSpring}
            className="absolute inset-0 -z-10 rounded-lg bg-background k-raise"
          />
        )}
        {children}
      </>
    ),
  });
}

export function PaginationPrevious({ className, children = "Previous", ...props }: PaginationLinkProps) {
  return (
    <PaginationLink aria-label="Go to previous page" className={cn("px-2 sm:pe-3", className)} {...props}>
      <CaretLeft weight="bold" className="rtl:-scale-x-100" />
      <span className="hidden sm:block">{children}</span>
    </PaginationLink>
  );
}

export function PaginationNext({ className, children = "Next", ...props }: PaginationLinkProps) {
  return (
    <PaginationLink aria-label="Go to next page" className={cn("px-2 sm:ps-3", className)} {...props}>
      <span className="hidden sm:block">{children}</span>
      <ChevronRight weight="bold" className="rtl:-scale-x-100" />
    </PaginationLink>
  );
}

export function PaginationEllipsis({ className, ...props }: ComponentProps<"span">) {
  return (
    <span data-slot="pagination-ellipsis" className={cn("flex size-8 items-center justify-center text-tertiary [&_svg]:size-4", className)} {...props}>
      <MoreHorizontal weight="bold" aria-hidden />
      <span className="sr-only">More pages</span>
    </span>
  );
}

/**
 * The pages to show: always the first and last, `siblings` either side of the current page, and
 * "ellipsis" for each gap. The list keeps a constant length so the controls don't jump around.
 */
export function paginationRange(page: number, total: number, siblings = 1): (number | "ellipsis")[] {
  const slots = siblings * 2 + 5; // first, last, current, 2 gaps
  if (total <= slots) return Array.from({ length: total }, (_, i) => i + 1);
  const start = Math.max(page - siblings, 2);
  const end = Math.min(page + siblings, total - 1);
  const showLeftGap = start > 3;
  const showRightGap = end < total - 2;
  if (!showLeftGap) {
    const count = siblings * 2 + 3;
    return [...Array.from({ length: count }, (_, i) => i + 1), "ellipsis", total];
  }
  if (!showRightGap) {
    const count = siblings * 2 + 3;
    return [1, "ellipsis", ...Array.from({ length: count }, (_, i) => total - count + 1 + i)];
  }
  return [1, "ellipsis", ...Array.from({ length: end - start + 1 }, (_, i) => start + i), "ellipsis", total];
}
