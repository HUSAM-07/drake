// Radio Group (Kobra): a single choice from several options. Radix RadioGroup underneath (arrow
// keys move and select, Tab enters at the checked option). With `animated` (on by default) the dot
// is one shared element that springs from the old option to the new one; off, it simply appears.
// Two parts: RadioGroup and RadioGroupItem (with an optional label and description). Vertical by
// default, `orientation="horizontal"` lays the options in a wrapping row.
import { createContext, useContext, useId, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { LayoutGroup, motion } from "motion/react";
import { cn, morphSpring, useControllableState, useReducedMotion } from "./_shared";

const Ctx = createContext<{ value: string; animated: boolean; group: string }>({ value: "", animated: true, group: "" });

export interface RadioGroupProps
  extends Omit<ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Root>, "value" | "defaultValue" | "onValueChange"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  animated?: boolean;
  invalid?: boolean;
}

export function RadioGroup({ value, defaultValue = "", onValueChange, animated = true, invalid, orientation = "vertical", className, children, ...props }: RadioGroupProps) {
  const [current, setCurrent] = useControllableState({ value, defaultValue, onChange: onValueChange });
  const group = useId();
  return (
    <Ctx.Provider value={{ value: current, animated, group }}>
      <LayoutGroup id={group}>
        <RadioGroupPrimitive.Root
          data-slot="radio-group"
          data-animated={animated}
          value={current}
          onValueChange={setCurrent}
          orientation={orientation}
          aria-invalid={invalid || undefined}
          className={cn(
            "group/radio-group",
            orientation === "horizontal" ? "flex flex-wrap gap-x-5 gap-y-2.5" : "grid w-fit gap-3",
            className,
          )}
          {...props}
        >
          {children}
        </RadioGroupPrimitive.Root>
      </LayoutGroup>
    </Ctx.Provider>
  );
}

export interface RadioGroupItemProps extends ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item> {
  /** Label beside the circle. Without it, give the item an aria-label. */
  children?: ReactNode;
  description?: ReactNode;
}

export function RadioGroupItem({ value, children, description, disabled, className, id, ...props }: RadioGroupItemProps) {
  const { value: selected, animated, group } = useContext(Ctx);
  const reduced = useReducedMotion();
  const auto = useId();
  const itemId = id ?? auto;
  const checked = selected === value;
  const descId = description ? `${itemId}-desc` : undefined;

  const circle = (
    <RadioGroupPrimitive.Item
      id={itemId}
      value={value}
      disabled={disabled}
      data-slot="radio-group-item"
      data-sound="select"
      aria-describedby={descId}
      className={cn(
        "peer relative flex size-4 shrink-0 items-center justify-center rounded-full border border-strong bg-background outline-none",
        "transition-[border-color,box-shadow] duration-150 after:absolute after:-inset-x-2.5 after:-inset-y-2",
        "focus-visible:ring-3 focus-visible:ring-ring/25 data-[state=checked]:border-primary",
        "group-aria-invalid/radio-group:border-destructive group-aria-invalid/radio-group:ring-3 group-aria-invalid/radio-group:ring-destructive/20",
        "disabled:cursor-not-allowed disabled:opacity-45",
        !children && className,
      )}
      {...props}
    >
      {checked &&
        (animated && !reduced ? (
          <motion.span
            layoutId={`${group}-dot`}
            data-slot="radio-group-indicator"
            className="absolute inset-[3px] rounded-full bg-primary"
            transition={morphSpring}
          />
        ) : (
          <span data-slot="radio-group-indicator" className="absolute inset-[3px] rounded-full bg-primary" />
        ))}
    </RadioGroupPrimitive.Item>
  );

  if (!children && !description) return circle;
  return (
    <div data-slot="radio-group-field" data-disabled={disabled || undefined} className={cn("group/field flex items-start gap-2.5", className)}>
      <div className="flex h-5 items-center">{circle}</div>
      <div className="grid min-w-0 gap-0.5">
        {children && (
          <label htmlFor={itemId} className="text-sm leading-5 font-medium select-none group-data-disabled/field:cursor-not-allowed group-data-disabled/field:opacity-45">
            {children}
          </label>
        )}
        {description && (
          <p id={descId} className="text-[13px] leading-5 text-muted-foreground group-data-disabled/field:opacity-45">
            {description}
          </p>
        )}
      </div>
    </div>
  );
}
