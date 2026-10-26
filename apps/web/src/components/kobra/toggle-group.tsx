// Toggle Group (Kobra): a two-state control, alone or conjoined into a bar. On Radix Toggle and
// ToggleGroup: Toggle is a single pressable (a "B" bold button); ToggleGroup + ToggleGroupItem
// make a bar, `type="single"` (text alignment) or `type="multiple"` (bold / italic / underline).
// Two looks (default: tone fills; outline: a hairline box), three sizes, and `spacing` (0 joins the
// items into one bar with squared inner corners; more spaces them as separate pills). Arrow keys
// move between items (Radix roving focus), Space / Enter press, disabled items are skipped.
import { createContext, useContext, type ComponentProps } from "react";
import { Toggle as TogglePrimitive, ToggleGroup as ToggleGroupPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./_shared";

export const toggleVariants = cva(
  [
    "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 font-medium whitespace-nowrap select-none",
    "text-muted-foreground transition-[background-color,color,box-shadow,scale] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
    "hover:bg-muted hover:text-foreground",
    "data-[state=on]:bg-secondary data-[state=on]:text-foreground",
    "outline-none focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-ring/50",
    "disabled:pointer-events-none disabled:opacity-40",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline: "bg-background k-raise data-[state=on]:bg-muted",
      },
      size: {
        sm: "h-8 min-w-8 rounded-md px-2 text-[13px] [&_svg:not([class*='size-'])]:size-3.5",
        default: "h-9 min-w-9 rounded-md px-2.5 text-sm",
        lg: "h-10 min-w-10 rounded-lg px-3 text-[15px] [&_svg:not([class*='size-'])]:size-[18px]",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type ToggleLook = VariantProps<typeof toggleVariants>;

export interface ToggleProps extends ComponentProps<typeof TogglePrimitive.Root>, ToggleLook {}

/** A single two-state button. Its accessible state is aria-pressed. */
export function Toggle({ className, variant, size, pressed, onPressedChange, ...props }: ToggleProps) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      data-variant={variant ?? "default"}
      data-sound={pressed ? "toggleOff" : "toggleOn"}
      pressed={pressed}
      onPressedChange={onPressedChange}
      className={cn(toggleVariants({ variant, size }), "active:scale-[0.96] motion-reduce:active:scale-100", className)}
      {...props}
    />
  );
}

const GroupContext = createContext<ToggleLook & { spacing: number }>({ variant: "default", size: "default", spacing: 0 });

export type ToggleGroupProps = ComponentProps<typeof ToggleGroupPrimitive.Root> &
  ToggleLook & {
    /** Gap between items in 4px steps; 0 joins them into one bar. */
    spacing?: number;
  };

export function ToggleGroup({ className, variant = "default", size = "default", spacing = 0, orientation = "horizontal", style, children, ...props }: ToggleGroupProps) {
  const joined = spacing === 0;
  return (
    <GroupContext.Provider value={{ variant, size, spacing }}>
      <ToggleGroupPrimitive.Root
        {...(props as ComponentProps<typeof ToggleGroupPrimitive.Root>)}
        data-slot="toggle-group"
        data-variant={variant}
        data-size={size}
        data-spacing={spacing}
        orientation={orientation}
        className={cn(
          "group/toggle-group flex w-fit max-w-full flex-row flex-wrap items-center data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch",
          joined && variant === "outline" && "rounded-lg k-raise",
          joined && variant === "default" && "rounded-lg",
          className,
        )}
        style={{ gap: joined ? 0 : spacing * 4, ...style }}
      >
        {children}
      </ToggleGroupPrimitive.Root>
    </GroupContext.Provider>
  );
}

export function ToggleGroupItem({ className, variant, size, ...props }: ComponentProps<typeof ToggleGroupPrimitive.Item> & ToggleLook) {
  const group = useContext(GroupContext);
  const v = variant ?? group.variant;
  const joined = group.spacing === 0;
  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      data-variant={v}
      data-sound="select"
      className={cn(
        toggleVariants({ variant: v, size: size ?? group.size }),
        joined && [
          // One bar: square inner corners, round the ends.
          "rounded-none",
          "group-data-[orientation=horizontal]/toggle-group:first:rounded-s-md group-data-[orientation=horizontal]/toggle-group:last:rounded-e-md",
          "group-data-[orientation=vertical]/toggle-group:first:rounded-t-md group-data-[orientation=vertical]/toggle-group:last:rounded-b-md",
          // The bar draws the outline once; items divide it with hairlines.
          v === "outline" &&
            "bg-transparent shadow-none group-data-[orientation=horizontal]/toggle-group:not-first:border-s group-data-[orientation=vertical]/toggle-group:not-first:border-t border-border",
        ],
        className,
      )}
      {...props}
    />
  );
}
