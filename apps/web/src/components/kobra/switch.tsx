// Switch (Kobra): a control for toggling a setting. Radix Switch underneath (a button with
// role="switch", Space/Enter toggle). The thumb springs across and stretches a little toward its
// destination while pressed, like a finger pushing it. Two sizes (sm, default), disabled, and an
// optional label (`children`) that toggles it too. Mirrors itself in right-to-left layouts.
import { useId, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Switch as SwitchPrimitive } from "radix-ui";
import { motion } from "motion/react";
import { cn, liquidSpring, useControllableState, useReducedMotion } from "./_shared";

const SIZES = {
  sm: { w: 26, h: 16, thumb: 12, stretch: 3 },
  default: { w: 34, h: 20, thumb: 16, stretch: 4 },
} as const;

export interface SwitchProps
  extends Omit<ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>, "checked" | "defaultChecked" | "onCheckedChange" | "value" | "defaultValue" | "children"> {
  value?: boolean;
  defaultValue?: boolean;
  onValueChange?: (value: boolean) => void;
  size?: keyof typeof SIZES;
  /** The label; clicking it toggles the switch. */
  children?: ReactNode;
}

export function Switch({ value, defaultValue = false, onValueChange, size = "default", children, disabled, className, id, onPointerDown, onKeyDown, onKeyUp, ...props }: SwitchProps) {
  const [on, setOn] = useControllableState({ value, defaultValue, onChange: onValueChange });
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotion();
  const auto = useId();
  const switchId = id ?? auto;
  const s = SIZES[size];
  const pad = (s.h - s.thumb) / 2;
  const width = pressed && !reduced ? s.thumb + s.stretch : s.thumb;
  const x = on ? s.w - pad * 2 - width : 0;

  const release = () => {
    setPressed(false);
    window.removeEventListener("pointerup", release);
    window.removeEventListener("pointercancel", release);
  };

  const control = (
    <SwitchPrimitive.Root
      id={switchId}
      data-slot="switch"
      data-size={size}
      checked={on}
      onCheckedChange={setOn}
      disabled={disabled}
      data-sound={on ? "toggleOff" : "toggleOn"}
      onPointerDown={(e) => {
        onPointerDown?.(e);
        if (disabled || e.button !== 0) return;
        setPressed(true);
        window.addEventListener("pointerup", release);
        window.addEventListener("pointercancel", release);
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.key === " " && !e.repeat) setPressed(true);
      }}
      onKeyUp={(e) => {
        onKeyUp?.(e);
        if (e.key === " ") setPressed(false);
      }}
      onBlur={() => setPressed(false)}
      style={{ width: s.w, height: s.h, padding: pad }}
      className={cn(
        "peer relative inline-flex shrink-0 items-center rounded-full outline-none rtl:-scale-x-100",
        "bg-strong transition-[background-color,box-shadow] duration-150 data-[state=checked]:bg-primary",
        "after:absolute after:-inset-x-2.5 after:-inset-y-2 focus-visible:ring-3 focus-visible:ring-ring/25",
        "disabled:cursor-not-allowed disabled:opacity-45",
        !children && className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb asChild>
        <motion.span
          data-slot="switch-thumb"
          aria-hidden
          className="pointer-events-none block rounded-full bg-background shadow-card data-[state=checked]:bg-primary-foreground dark:data-[state=unchecked]:bg-foreground"
          style={{ height: s.thumb }}
          initial={false}
          animate={{ x, width }}
          transition={reduced ? { duration: 0 } : liquidSpring}
        />
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  );

  if (!children) return control;
  return (
    <div data-slot="switch-field" data-disabled={disabled || undefined} className={cn("group/field inline-flex items-center gap-3", className)}>
      {control}
      <label htmlFor={switchId} data-slot="switch-label" className="text-sm leading-none font-medium select-none group-data-disabled/field:cursor-not-allowed group-data-disabled/field:opacity-45">
        {children}
      </label>
    </div>
  );
}
