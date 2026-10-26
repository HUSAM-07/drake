// Checkbox (Kobra): a binary or indeterminate selection control. Radix Checkbox underneath, in two
// shapes (square, the default, and round), checked / unchecked / indeterminate with a check stroke
// that draws itself in, an optional label and description, disabled and invalid states. Kobra's
// value / defaultValue / onValueChange carry the checked state (true, false or "indeterminate").
import { useId, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Checkbox as CheckboxPrimitive } from "radix-ui";
import { motion } from "motion/react";
import { cn, DUR, EASE, useControllableState, useReducedMotion } from "./_shared";

export type CheckedState = boolean | "indeterminate";

export interface CheckboxProps
  extends Omit<ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>, "checked" | "defaultChecked" | "onCheckedChange" | "value" | "defaultValue" | "children"> {
  value?: CheckedState;
  defaultValue?: CheckedState;
  onValueChange?: (value: CheckedState) => void;
  shape?: "square" | "round";
  /** Label beside the box; clicking it toggles the box. */
  children?: ReactNode;
  description?: ReactNode;
  invalid?: boolean;
}

export function Checkbox({
  value,
  defaultValue = false,
  onValueChange,
  shape = "square",
  children,
  description,
  invalid,
  disabled,
  className,
  id,
  ...props
}: CheckboxProps) {
  const [checked, setChecked] = useControllableState<CheckedState>({ value, defaultValue, onChange: onValueChange });
  const auto = useId();
  const boxId = id ?? auto;
  const descId = description ? `${boxId}-desc` : undefined;

  const box = (
    <CheckboxPrimitive.Root
      id={boxId}
      data-slot="checkbox"
      data-shape={shape}
      checked={checked}
      onCheckedChange={(c) => setChecked(c)}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      aria-describedby={descId}
      data-sound={checked === true ? "toggleOff" : "toggleOn"}
      className={cn(
        "peer relative flex size-4 shrink-0 items-center justify-center border border-strong bg-background text-primary-foreground outline-none",
        "transition-[background-color,border-color,box-shadow] duration-150",
        "after:absolute after:-inset-x-2.5 after:-inset-y-2 focus-visible:ring-3 focus-visible:ring-ring/25",
        "data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary",
        "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
        "disabled:cursor-not-allowed disabled:opacity-45",
        shape === "round" ? "rounded-full" : "rounded-[4px]",
        !children && className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator data-slot="checkbox-indicator" forceMount className="pointer-events-none grid place-content-center">
        <CheckMark state={checked} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );

  if (!children && !description) return box;
  return (
    <div data-slot="checkbox-field" data-disabled={disabled || undefined} className={cn("group/field flex items-start gap-2.5", className)}>
      <div className="flex h-5 items-center">{box}</div>
      <div className="grid min-w-0 gap-0.5">
        {children && (
          <label htmlFor={boxId} data-slot="checkbox-label" className="text-sm leading-5 font-medium select-none group-data-disabled/field:cursor-not-allowed group-data-disabled/field:opacity-45">
            {children}
          </label>
        )}
        {description && (
          <p id={descId} data-slot="checkbox-description" className={cn("text-[13px] leading-5 text-muted-foreground group-data-disabled/field:opacity-45", invalid && "text-destructive")}>
            {description}
          </p>
        )}
      </div>
    </div>
  );
}

/** The stroke: a tick that draws itself, or a dash for indeterminate. */
function CheckMark({ state }: { state: CheckedState }) {
  const reduced = useReducedMotion();
  const t = { duration: reduced ? 0 : DUR.base, ease: EASE };
  return (
    <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="size-3">
      <motion.path
        d="M2.2 6.3 4.8 8.8 9.8 3.2"
        initial={false}
        animate={{ pathLength: state === true ? 1 : 0, opacity: state === true ? 1 : 0 }}
        transition={t}
      />
      <motion.path d="M3 6h6" initial={false} animate={{ pathLength: state === "indeterminate" ? 1 : 0, opacity: state === "indeterminate" ? 1 : 0 }} transition={t} />
    </svg>
  );
}
