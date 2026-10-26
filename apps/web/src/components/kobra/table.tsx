// Table (Kobra): rows and columns of structured data, as eight parts you arrange yourself
// (Table, TableHeader, TableBody, TableFooter, TableRow, TableHead, TableCell, TableCaption), each
// taking its native element's props. A rounded card with a tinted header row, hairline rows and
// column dividers, a row hover, a selected row (data-state="selected" or aria-selected), and
// end-aligned numeric or mono cells. The table scrolls sideways inside its own frame on phones;
// give it a min width (className="min-w-[28rem]") so columns keep their shape.
import type { ComponentProps } from "react";
import { cn } from "./_shared";

type Align = "start" | "center" | "end";
const ALIGN: Record<Align, string> = { start: "text-start", center: "text-center", end: "text-end" };

export interface TableProps extends ComponentProps<"table"> {
  /** Classes for the scrolling card around the table. */
  containerClassName?: string;
}

export function Table({ className, containerClassName, ...props }: TableProps) {
  return (
    <div data-slot="table-container" className={cn("relative w-full overflow-x-auto overscroll-x-contain rounded-xl border border-border bg-card", containerClassName)}>
      <table data-slot="table" className={cn("w-full caption-bottom border-collapse text-sm", className)} {...props} />
    </div>
  );
}

export function TableHeader({ className, ...props }: ComponentProps<"thead">) {
  return <thead data-slot="table-header" className={cn("bg-muted [&_tr]:border-b [&_tr]:hover:bg-transparent", className)} {...props} />;
}

export function TableBody({ className, ...props }: ComponentProps<"tbody">) {
  return <tbody data-slot="table-body" className={cn("[&_tr:last-child]:border-0", className)} {...props} />;
}

export function TableFooter({ className, ...props }: ComponentProps<"tfoot">) {
  return <tfoot data-slot="table-footer" className={cn("border-t border-border bg-muted/60 font-medium [&>tr]:last:border-b-0 [&_tr]:hover:bg-transparent", className)} {...props} />;
}

export function TableRow({ className, ...props }: ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b border-border transition-colors duration-150 hover:bg-muted/50 has-aria-expanded:bg-muted/50",
        "data-[state=selected]:bg-accent aria-selected:bg-accent",
        className,
      )}
      {...props}
    />
  );
}

export interface TableHeadProps extends Omit<ComponentProps<"th">, "align"> {
  align?: Align;
}

export function TableHead({ className, align = "start", scope = "col", ...props }: TableHeadProps) {
  return (
    <th
      data-slot="table-head"
      scope={scope}
      className={cn(
        "h-9 border-border px-4 align-middle text-[13px] font-medium whitespace-nowrap text-foreground-2 not-last:border-e [&:has([role=checkbox])]:pe-0",
        ALIGN[align],
        className,
      )}
      {...props}
    />
  );
}

export interface TableCellProps extends Omit<ComponentProps<"td">, "align"> {
  align?: Align;
  /** Monospace (file names, IDs, hashes). */
  mono?: boolean;
}

export function TableCell({ className, align = "start", mono = false, ...props }: TableCellProps) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "h-10 border-border px-4 align-middle whitespace-nowrap tabular-nums not-last:border-e [&:has([role=checkbox])]:pe-0",
        ALIGN[align],
        mono && "font-mono text-[13px]",
        className,
      )}
      {...props}
    />
  );
}

export function TableCaption({ className, ...props }: ComponentProps<"caption">) {
  return <caption data-slot="table-caption" className={cn("border-t border-border px-4 py-2.5 text-start text-[13px] text-muted-foreground", className)} {...props} />;
}
