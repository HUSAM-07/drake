// Avatar (Kobra): an image or fallback representing a person. Seven parts on Radix Avatar:
// Avatar, AvatarImage, AvatarFallback (initials from `name`), AvatarBadge (a status dot or a tiny
// icon), AvatarGroup (overlapping, ringed in the page colour, spreads and lifts on hover or focus),
// AvatarGroupCount ("+2") and AvatarProvider (sets size and shape for everything inside it).
// Sizes xs–xl, circle or rounded-square. The fallback shows while the photo loads and stays when
// it fails; `tooltip` names the person on hover and keyboard focus.
import { Children, cloneElement, createContext, isValidElement, useContext, type ComponentProps, type CSSProperties, type HTMLAttributes, type ReactElement, type ReactNode } from "react";
import { Avatar as AvatarPrimitive, Tooltip as TooltipPrimitive } from "radix-ui";
import { cva } from "class-variance-authority";
import { cn, initials } from "./_shared";
import "./styles/avatar.css";

export type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";
export type AvatarShape = "circle" | "square";

const SIZE_PX: Record<AvatarSize, number> = { xs: 20, sm: 28, md: 36, lg: 44, xl: 56 };

interface AvatarCtx {
  size: AvatarSize;
  shape: AvatarShape;
  name?: string;
}
const AvatarContext = createContext<AvatarCtx>({ size: "md", shape: "circle" });

/** Sets the size and shape of every avatar (and group count) inside it. */
export function AvatarProvider({ size = "md", shape = "circle", children }: { size?: AvatarSize; shape?: AvatarShape; children: ReactNode }) {
  return <AvatarContext.Provider value={{ size, shape }}>{children}</AvatarContext.Provider>;
}

const avatarVariants = cva(
  // The hairline sits on top of the photo (after:) so light photos keep an edge on light pages.
  "group/avatar relative isolate inline-flex shrink-0 select-none items-center justify-center bg-muted align-middle after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-border outline-none focus-visible:ring-3 focus-visible:ring-ring/25",
  {
    variants: {
      size: {
        xs: "size-5 text-[9px]",
        sm: "size-7 text-[11px]",
        md: "size-9 text-[13px]",
        lg: "size-11 text-[15px]",
        xl: "size-14 text-lg",
      },
      shape: { circle: "rounded-full", square: "" },
    },
    compoundVariants: [
      { shape: "square", size: "xs", className: "rounded-[5px]" },
      { shape: "square", size: "sm", className: "rounded-md" },
      { shape: "square", size: "md", className: "rounded-lg" },
      { shape: "square", size: "lg", className: "rounded-[10px]" },
      { shape: "square", size: "xl", className: "rounded-xl" },
    ],
  },
);

export interface AvatarProps extends ComponentProps<typeof AvatarPrimitive.Root> {
  size?: AvatarSize;
  shape?: AvatarShape;
  /** The person's name: the image's alt text, the fallback's initials and the tooltip. */
  name?: string;
  /** Show `name` in a tooltip on hover and focus (makes the avatar focusable). */
  tooltip?: boolean;
}

export function Avatar({ size, shape, name, tooltip = false, className, children, ...props }: AvatarProps) {
  const ctx = useContext(AvatarContext);
  const s = size ?? ctx.size;
  const sh = shape ?? ctx.shape;
  const root = (
    <AvatarPrimitive.Root
      data-slot="avatar"
      data-size={s}
      data-shape={sh}
      tabIndex={tooltip && name ? 0 : undefined}
      aria-label={tooltip && name ? name : undefined}
      className={cn(avatarVariants({ size: s, shape: sh }), className)}
      {...props}
    >
      <AvatarContext.Provider value={{ size: s, shape: sh, name }}>{children}</AvatarContext.Provider>
    </AvatarPrimitive.Root>
  );
  if (!tooltip || !name) return root;
  return (
    <TooltipPrimitive.Provider delayDuration={150}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{root}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            data-slot="tooltip-content"
            side="top"
            sideOffset={6}
            className="z-50 rounded-md bg-foreground px-2 py-1 text-xs text-background animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 motion-reduce:zoom-in-100 motion-reduce:zoom-out-100"
          >
            {name}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}

/** The photo. It only appears once loaded; until then (or if it fails) the fallback shows. */
export function AvatarImage({ className, alt, ...props }: ComponentProps<typeof AvatarPrimitive.Image>) {
  const { name } = useContext(AvatarContext);
  return (
    <AvatarPrimitive.Image
      data-slot="avatar-image"
      alt={alt ?? name ?? ""}
      className={cn("size-full rounded-[inherit] object-cover animate-in fade-in-0 duration-200", className)}
      {...props}
    />
  );
}

/** Initials (from the avatar's `name`) or any content, shown while the image loads or when it fails. */
export function AvatarFallback({ className, children, delayMs, ...props }: ComponentProps<typeof AvatarPrimitive.Fallback>) {
  const { name } = useContext(AvatarContext);
  return (
    <AvatarPrimitive.Fallback
      data-slot="avatar-fallback"
      delayMs={delayMs}
      aria-hidden={children == null && !!name ? true : undefined}
      className={cn("flex size-full items-center justify-center rounded-[inherit] bg-muted font-medium text-muted-foreground [&_svg]:size-[55%]", className)}
      {...props}
    >
      {children ?? (name ? initials(name) : null)}
    </AvatarPrimitive.Fallback>
  );
}

export type AvatarStatus = "online" | "busy" | "away" | "offline";
const STATUS_CLASS: Record<AvatarStatus, string> = {
  online: "bg-success",
  busy: "bg-destructive",
  away: "bg-warning",
  offline: "bg-background shadow-[inset_0_0_0_1.5px_currentColor] text-tertiary",
};
const BADGE_SIZE: Record<AvatarSize, string> = { xs: "size-1.5", sm: "size-2", md: "size-2.5", lg: "size-3", xl: "size-3.5" };

/** A status dot (or a tiny icon via children) on the avatar's lower edge. */
export function AvatarBadge({ status = "online", className, children, ...props }: HTMLAttributes<HTMLSpanElement> & { status?: AvatarStatus }) {
  const { size, shape } = useContext(AvatarContext);
  return (
    <span
      data-slot="avatar-badge"
      data-status={status}
      role="img"
      aria-label={props["aria-label"] ?? (children ? undefined : status)}
      className={cn(
        "absolute z-10 inline-flex items-center justify-center rounded-full ring-2 ring-background [&_svg]:size-[70%]",
        shape === "circle" ? "end-0 bottom-0" : "-end-0.5 -bottom-0.5",
        children ? cn("bg-primary text-primary-foreground", { xs: "size-2.5", sm: "size-3", md: "size-3.5", lg: "size-4", xl: "size-5" }[size]) : cn(STATUS_CLASS[status], BADGE_SIZE[size]),
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export interface AvatarGroupProps extends HTMLAttributes<HTMLDivElement> {
  size?: AvatarSize;
  shape?: AvatarShape;
  /** Show at most this many avatars, then a "+N" count. */
  max?: number;
}

/** Overlapping avatars, each ringed in the page colour. They spread a little on hover or focus. */
export function AvatarGroup({ size, shape, max, className, style, children, ...props }: AvatarGroupProps) {
  const ctx = useContext(AvatarContext);
  const s = size ?? ctx.size;
  const sh = shape ?? ctx.shape;
  const all = Children.toArray(children).filter(isValidElement) as ReactElement<{ style?: CSSProperties }>[];
  const shown = max != null && all.length > max ? all.slice(0, max) : all;
  const hidden = all.length - shown.length;
  const items = hidden > 0 ? [...shown, <AvatarGroupCount key="__count">+{hidden}</AvatarGroupCount>] : shown;
  return (
    <AvatarContext.Provider value={{ size: s, shape: sh }}>
      <div
        data-slot="avatar-group"
        role="group"
        className={cn("group/avatar-group isolate flex items-center", className)}
        style={{ "--avatar-overlap": `${Math.round(SIZE_PX[s] * 0.28)}px`, ...style } as CSSProperties}
        {...props}
      >
        {items.map((child, i) => cloneElement(child, { key: child.key ?? i, style: { ...child.props.style, "--i": i, zIndex: items.length - i } as CSSProperties }))}
      </div>
    </AvatarContext.Provider>
  );
}

/** The "+2" at the end of a group. */
export function AvatarGroupCount({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const { size, shape } = useContext(AvatarContext);
  return (
    <div
      data-slot="avatar-group-count"
      className={cn(avatarVariants({ size, shape }), "font-medium text-muted-foreground tabular-nums after:hidden", className)}
      {...props}
    />
  );
}
