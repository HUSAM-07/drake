// Dropdown Menu (Kobra): a menu opened from a trigger. Radix DropdownMenu underneath (arrow keys,
// Home/End, type-ahead, submenus on →/←, Esc, focus return), in two densities (`size` default /
// small). Checkbox and radio items lead with a round check tile; items can carry a shortcut
// (Kbd chips), be disabled, or be destructive; submenus open to the side. Floating surface:
// bg-popover + shadow-flyout, rounded-xl, growing out of the trigger, instant under reduced
// motion. Long menus scroll inside. Fifteen parts: DropdownMenu, DropdownMenuTrigger,
// DropdownMenuPortal, DropdownMenuContent, DropdownMenuGroup, DropdownMenuLabel,
// DropdownMenuItem, DropdownMenuCheckboxItem, DropdownMenuRadioGroup, DropdownMenuRadioItem,
// DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuSub, DropdownMenuSubTrigger,
// DropdownMenuSubContent. The class recipes are shared with ContextMenu (menuStyles).
import "./styles/overlays.css";
import { createContext, useContext, type ComponentProps, type HTMLAttributes } from "react";
import { DropdownMenu as MenuPrimitive } from "radix-ui";
import { Check, ChevronRight } from "@/components/icons-kobra";
import { cn } from "./_shared";
import { Shortcut } from "./kbd";

export type MenuSize = "default" | "small";

/** Class recipes shared by DropdownMenu and ContextMenu. */
export const menuStyles = {
  content:
    "k-float z-50 min-w-48 max-w-[calc(100vw-1.5rem)] overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl bg-popover p-1 text-popover-foreground shadow-flyout outline-none",
  item: (size: MenuSize = "default") =>
    cn(
      "group/item relative flex w-full cursor-default items-center rounded-lg text-foreground outline-none select-none",
      "transition-colors duration-150 data-highlighted:bg-accent data-[state=open]:bg-accent",
      "data-disabled:pointer-events-none data-disabled:opacity-45",
      "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&>svg]:text-muted-foreground",
      size === "small" ? "min-h-7 gap-2 px-2 text-[13px] [&_svg:not([class*='size-'])]:size-3.5" : "min-h-9 gap-2.5 px-2.5 text-sm [&_svg:not([class*='size-'])]:size-4",
    ),
  destructive: "text-destructive data-highlighted:bg-destructive-subtle [&>svg]:text-destructive",
  inset: (size: MenuSize = "default") => (size === "small" ? "pl-7.5" : "pl-9"),
  label: (size: MenuSize = "default") => cn("font-medium text-tertiary", size === "small" ? "px-2 pt-1.5 pb-0.5 text-[11px]" : "px-2.5 pt-2 pb-1 text-xs"),
  separator: "-mx-1 my-1 h-px bg-border-faint",
  shortcut: "ml-auto flex shrink-0 items-center gap-0.5 pl-4 text-xs tracking-wide text-tertiary",
};

const SizeContext = createContext<MenuSize>("default");
export const useMenuSize = () => useContext(SizeContext);

export interface DropdownMenuProps extends ComponentProps<typeof MenuPrimitive.Root> {
  /** Row density. */
  size?: MenuSize;
}

export function DropdownMenu({ size = "default", defaultOpen = false, modal = true, ...props }: DropdownMenuProps) {
  return (
    <SizeContext.Provider value={size}>
      <MenuPrimitive.Root data-slot="dropdown-menu" defaultOpen={defaultOpen} modal={modal} {...props} />
    </SizeContext.Provider>
  );
}

export function DropdownMenuTrigger(props: ComponentProps<typeof MenuPrimitive.Trigger>) {
  return <MenuPrimitive.Trigger data-slot="dropdown-menu-trigger" data-sound="open" {...props} />;
}

export function DropdownMenuPortal(props: ComponentProps<typeof MenuPrimitive.Portal>) {
  return <MenuPrimitive.Portal data-slot="dropdown-menu-portal" {...props} />;
}

export function DropdownMenuContent({ className, sideOffset = 6, align = "start", collisionPadding = 12, ...props }: ComponentProps<typeof MenuPrimitive.Content>) {
  const size = useMenuSize();
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Content
        data-slot="dropdown-menu-content"
        data-size={size}
        sideOffset={sideOffset}
        align={align}
        collisionPadding={collisionPadding}
        className={cn(menuStyles.content, "max-h-(--radix-dropdown-menu-content-available-height)", className)}
        {...props}
      />
    </MenuPrimitive.Portal>
  );
}

export function DropdownMenuGroup(props: ComponentProps<typeof MenuPrimitive.Group>) {
  return <MenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />;
}

export function DropdownMenuLabel({ className, inset, ...props }: ComponentProps<typeof MenuPrimitive.Label> & { inset?: boolean }) {
  const size = useMenuSize();
  return <MenuPrimitive.Label data-slot="dropdown-menu-label" className={cn(menuStyles.label(size), inset && menuStyles.inset(size), className)} {...props} />;
}

export interface DropdownMenuItemProps extends ComponentProps<typeof MenuPrimitive.Item> {
  variant?: "default" | "destructive";
  /** Indent to line up with checkbox and radio rows. */
  inset?: boolean;
}

export function DropdownMenuItem({ className, variant = "default", inset, ...props }: DropdownMenuItemProps) {
  const size = useMenuSize();
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-variant={variant}
      data-sound={variant === "destructive" ? "destructive" : "select"}
      className={cn(menuStyles.item(size), variant === "destructive" && menuStyles.destructive, inset && menuStyles.inset(size), className)}
      {...props}
    />
  );
}

/** The round tile checkbox and radio rows lead with: an empty ring, or an ink disc with a check. */
function CheckTile({ size }: { size: MenuSize }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full ring-1 ring-strong ring-inset transition-colors duration-150",
        "group-data-[state=checked]/item:bg-primary group-data-[state=checked]/item:text-primary-foreground group-data-[state=checked]/item:ring-transparent",
        size === "small" ? "size-4" : "size-[18px]",
      )}
    >
      <MenuPrimitive.ItemIndicator className="flex animate-in duration-150 fade-in-0 zoom-in-50 motion-reduce:animate-none">
        <Check weight="bold" className={size === "small" ? "size-2.5" : "size-3"} />
      </MenuPrimitive.ItemIndicator>
    </span>
  );
}

export function DropdownMenuCheckboxItem({ className, children, ...props }: ComponentProps<typeof MenuPrimitive.CheckboxItem>) {
  const size = useMenuSize();
  return (
    <MenuPrimitive.CheckboxItem data-slot="dropdown-menu-checkbox-item" data-sound="select" className={cn(menuStyles.item(size), className)} {...props}>
      <CheckTile size={size} />
      {children}
    </MenuPrimitive.CheckboxItem>
  );
}

export function DropdownMenuRadioGroup(props: ComponentProps<typeof MenuPrimitive.RadioGroup>) {
  return <MenuPrimitive.RadioGroup data-slot="dropdown-menu-radio-group" {...props} />;
}

export function DropdownMenuRadioItem({ className, children, ...props }: ComponentProps<typeof MenuPrimitive.RadioItem>) {
  const size = useMenuSize();
  return (
    <MenuPrimitive.RadioItem data-slot="dropdown-menu-radio-item" data-sound="select" className={cn(menuStyles.item(size), className)} {...props}>
      <CheckTile size={size} />
      {children}
    </MenuPrimitive.RadioItem>
  );
}

export function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof MenuPrimitive.Separator>) {
  return <MenuPrimitive.Separator data-slot="dropdown-menu-separator" className={cn(menuStyles.separator, className)} {...props} />;
}

/** A shortcut hint at the end of a row: `keys="mod+S"` draws Kbd chips; children render as text. */
export function DropdownMenuShortcut({ keys, className, children, ...props }: HTMLAttributes<HTMLSpanElement> & { keys?: string }) {
  return (
    <span data-slot="dropdown-menu-shortcut" className={cn(menuStyles.shortcut, className)} {...props}>
      {keys ? <Shortcut keys={keys} size="sm" className="gap-0.5" /> : children}
    </span>
  );
}

export function DropdownMenuSub(props: ComponentProps<typeof MenuPrimitive.Sub>) {
  return <MenuPrimitive.Sub data-slot="dropdown-menu-sub" {...props} />;
}

export function DropdownMenuSubTrigger({ className, inset, children, ...props }: ComponentProps<typeof MenuPrimitive.SubTrigger> & { inset?: boolean }) {
  const size = useMenuSize();
  return (
    <MenuPrimitive.SubTrigger data-slot="dropdown-menu-sub-trigger" data-sound="select" className={cn(menuStyles.item(size), inset && menuStyles.inset(size), className)} {...props}>
      {children}
      <ChevronRight weight="bold" className="ml-auto size-3.5 text-muted-foreground" />
    </MenuPrimitive.SubTrigger>
  );
}

export function DropdownMenuSubContent({ className, sideOffset = 4, collisionPadding = 12, ...props }: ComponentProps<typeof MenuPrimitive.SubContent>) {
  const size = useMenuSize();
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.SubContent
        data-slot="dropdown-menu-sub-content"
        data-size={size}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(menuStyles.content, "max-h-(--radix-dropdown-menu-content-available-height)", className)}
        {...props}
      />
    </MenuPrimitive.Portal>
  );
}
