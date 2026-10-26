// Alert (Kobra): a callout for important contextual information. Four tones (error, warning,
// success, info) as a tinted panel with a solid icon tile, a title, a description and an action on
// the right (Undo, Retry, or a dismiss). Five parts you arrange: Alert, AlertMark, AlertTitle,
// AlertDescription, AlertAction. Errors and warnings are announced (role="alert"); success and
// info are polite (role="status"). Links inside the copy are underlined.
import { createContext, useContext, type HTMLAttributes, type ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { CheckCircle2, InfoIcon, OctagonXIcon, TriangleAlert } from "@/components/icons-kobra";
import { cn } from "./_shared";

export type AlertVariant = "error" | "warning" | "success" | "info";

const alertVariants = cva(
  // Three columns: the mark, the copy, the action. Margins (not a column gap) space them, so an
  // alert without a mark or an action has no stray indent.
  "group/alert relative grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-start rounded-lg px-2.5 py-2 text-start text-sm",
  {
    variants: {
      variant: {
        error: "bg-destructive-subtle text-destructive *:data-[slot=alert-mark]:bg-destructive",
        warning: "bg-warning-subtle text-warning *:data-[slot=alert-mark]:bg-warning",
        success: "bg-success-subtle text-success *:data-[slot=alert-mark]:bg-success",
        info: "bg-info-subtle text-info *:data-[slot=alert-mark]:bg-info",
      },
    },
    defaultVariants: { variant: "warning" },
  },
);

const VariantContext = createContext<AlertVariant>("warning");

export interface AlertProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof alertVariants> {}

export function Alert({ className, variant, role, ...props }: AlertProps) {
  const v = variant ?? "warning";
  return (
    <VariantContext.Provider value={v}>
      <div
        data-slot="alert"
        data-variant={v}
        role={role ?? (v === "error" || v === "warning" ? "alert" : "status")}
        className={cn(alertVariants({ variant: v }), className)}
        {...props}
      />
    </VariantContext.Provider>
  );
}

const MARKS = { error: OctagonXIcon, warning: TriangleAlert, success: CheckCircle2, info: InfoIcon } as const;

/** The solid tile in the alert's tone. Defaults to the tone's icon; pass children to replace it. */
export function AlertMark({ className, children, ...props }: HTMLAttributes<HTMLSpanElement> & { children?: ReactNode }) {
  const v = useContext(VariantContext);
  const Glyph = MARKS[v];
  return (
    <span
      data-slot="alert-mark"
      aria-hidden
      className={cn(
        "col-start-1 row-span-2 row-start-1 me-2.5 grid size-8 shrink-0 place-items-center self-center rounded-md text-background [&_svg]:size-[18px]",
        className,
      )}
      {...props}
    >
      {children ?? <Glyph weight="bold" />}
    </span>
  );
}

const copy = "[&_a]:font-medium [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground";

export function AlertTitle({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="alert-title" className={cn("col-start-2 min-w-0 leading-5 font-medium break-words", copy, className)} {...props} />;
}

export function AlertDescription({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="alert-description"
      className={cn("col-start-2 min-w-0 leading-5 break-words text-foreground-2 text-pretty [&_p:not(:last-child)]:mb-2", copy, className)}
      {...props}
    />
  );
}

/** The control on the right: a Button (Undo, Retry) or an icon button that dismisses. */
export function AlertAction({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="alert-action" className={cn("col-start-3 row-span-2 row-start-1 ms-2.5 flex items-center gap-1 self-center", className)} {...props} />;
}
