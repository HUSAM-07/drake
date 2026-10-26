// Select (Kobra): an option picker, as a styled menu or the native control. The menu is Radix
// Select (typeahead, arrows, Home/End, Esc, scroll buttons when long) in ten parts: Select,
// SelectTrigger, SelectValue, SelectContent, SelectGroup, SelectLabel, SelectItem, SelectSeparator,
// SelectScrollUpButton, SelectScrollDownButton. NativeSelect is the platform <select> dressed to
// match, for forms and phones where the OS picker is the better choice. Both take a placeholder,
// disabled, `aria-invalid` and long option text (the trigger clamps to one line).
import type { ComponentPropsWithoutRef, SelectHTMLAttributes } from "react";
import { Select as SelectPrimitive } from "radix-ui";
import { Check, ChevronDown, ChevronUpIcon } from "@/components/icons-kobra";
import { cn, useControllableState } from "./_shared";

const triggerBase = [
  "flex w-full min-w-0 items-center justify-between gap-2 rounded-lg bg-background ps-3 pe-2 text-sm whitespace-nowrap k-raise outline-none select-none",
  "transition-[background-color,box-shadow] duration-150 hover:bg-accent/60",
  "focus-visible:ring-3 focus-visible:ring-ring/25",
  "aria-invalid:shadow-none aria-invalid:ring-1 aria-invalid:ring-destructive aria-invalid:focus-visible:ring-3 aria-invalid:focus-visible:ring-destructive/25",
  "disabled:cursor-not-allowed disabled:opacity-45",
];

export interface SelectProps extends Omit<ComponentPropsWithoutRef<typeof SelectPrimitive.Root>, "value" | "defaultValue" | "onValueChange"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}

export function Select({ value, defaultValue, onValueChange, ...props }: SelectProps) {
  const [current, setCurrent] = useControllableState<string | undefined>({
    value,
    defaultValue,
    onChange: onValueChange as ((v: string | undefined) => void) | undefined,
  });
  return <SelectPrimitive.Root data-slot="select" value={current ?? ""} onValueChange={setCurrent} {...props} />;
}

export function SelectTrigger({ className, children, size = "default", ...props }: ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger> & { size?: "sm" | "default" }) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      data-sound="open"
      className={cn(
        triggerBase,
        size === "sm" ? "h-8 text-[13px]" : "h-9",
        "data-placeholder:text-muted-foreground [&>[data-slot=select-value]]:min-w-0 [&>[data-slot=select-value]]:truncate [&>[data-slot=select-value]]:text-start",
        className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 in-data-[state=open]:rotate-180" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectValue(props: ComponentPropsWithoutRef<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />;
}

export function SelectContent({ className, children, position = "popper", sideOffset = 6, ...props }: ComponentPropsWithoutRef<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        data-slot="select-content"
        position={position}
        sideOffset={sideOffset}
        className={cn(
          "relative z-50 max-h-(--radix-select-content-available-height) min-w-36 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-flyout",
          "origin-(--radix-select-content-transform-origin) data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.97]",
          "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-[0.97] motion-reduce:zoom-in-100 motion-reduce:zoom-out-100",
          position === "popper" && "w-full max-w-[min(22rem,calc(100vw-2rem))] min-w-(--radix-select-trigger-width) data-[side=bottom]:slide-in-from-top-1 data-[side=top]:slide-in-from-bottom-1",
          className,
        )}
        {...props}
      >
        <SelectScrollUpButton />
        <SelectPrimitive.Viewport data-slot="select-viewport" className="p-1">
          {children}
        </SelectPrimitive.Viewport>
        <SelectScrollDownButton />
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

export function SelectGroup(props: ComponentPropsWithoutRef<typeof SelectPrimitive.Group>) {
  return <SelectPrimitive.Group data-slot="select-group" {...props} />;
}

export function SelectLabel({ className, ...props }: ComponentPropsWithoutRef<typeof SelectPrimitive.Label>) {
  return <SelectPrimitive.Label data-slot="select-label" className={cn("px-2 pt-2 pb-1 text-xs text-muted-foreground", className)} {...props} />;
}

export function SelectItem({ className, children, ...props }: ComponentPropsWithoutRef<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      data-sound="select"
      className={cn(
        "relative flex w-full cursor-default items-start gap-2 rounded-md py-1.5 ps-2 pe-8 text-sm outline-none select-none",
        "data-highlighted:bg-accent data-disabled:pointer-events-none data-disabled:opacity-45",
        className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <span className="absolute end-2 top-2 flex size-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <Check className="size-4" />
        </SelectPrimitive.ItemIndicator>
      </span>
    </SelectPrimitive.Item>
  );
}

export function SelectSeparator({ className, ...props }: ComponentPropsWithoutRef<typeof SelectPrimitive.Separator>) {
  return <SelectPrimitive.Separator data-slot="select-separator" className={cn("-mx-1 my-1 h-px bg-border-faint", className)} {...props} />;
}

export function SelectScrollUpButton({ className, ...props }: ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollUpButton>) {
  return (
    <SelectPrimitive.ScrollUpButton data-slot="select-scroll-up-button" className={cn("flex h-6 cursor-default items-center justify-center text-muted-foreground", className)} {...props}>
      <ChevronUpIcon className="size-4" />
    </SelectPrimitive.ScrollUpButton>
  );
}

export function SelectScrollDownButton({ className, ...props }: ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollDownButton>) {
  return (
    <SelectPrimitive.ScrollDownButton data-slot="select-scroll-down-button" className={cn("flex h-6 cursor-default items-center justify-center text-muted-foreground", className)} {...props}>
      <ChevronDown className="size-4" />
    </SelectPrimitive.ScrollDownButton>
  );
}

export interface NativeSelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size" | "value" | "defaultValue"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  size?: "sm" | "default";
  /** Shown as a disabled first option while nothing is chosen. */
  placeholder?: string;
}

/** The platform <select>, styled like SelectTrigger. Children are plain <option> / <optgroup>. */
export function NativeSelect({ value, defaultValue, onValueChange, onChange, size = "default", placeholder, className, children, ...props }: NativeSelectProps) {
  const [current, setCurrent] = useControllableState({ value, defaultValue: defaultValue ?? "", onChange: onValueChange });
  return (
    <div data-slot="native-select" className={cn("relative w-full min-w-0", className)}>
      <select
        value={current}
        onChange={(e) => {
          onChange?.(e);
          setCurrent(e.target.value);
        }}
        className={cn(triggerBase, "appearance-none truncate pe-8 [&_option]:bg-popover [&_option]:text-foreground", size === "sm" ? "h-8 text-[13px]" : "h-9", current === "" && "text-muted-foreground")}
        {...props}
      >
        {placeholder !== undefined && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute end-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}
