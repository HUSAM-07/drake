// Context Menu (Kobra): actions opened from a secondary click, or a long-press on touch. Radix
// ContextMenu underneath (positions at the pointer, arrow keys, type-ahead, submenus, Esc).
// Same rows as DropdownMenu (shared menuStyles), but checkbox and radio rows show their check at
// the end, the way desktop context menus do. The trigger area blocks the iOS callout so the
// long-press reaches the menu. Fifteen parts: ContextMenu, ContextMenuTrigger, ContextMenuPortal,
// ContextMenuContent, ContextMenuGroup, ContextMenuLabel, ContextMenuItem,
// ContextMenuCheckboxItem, ContextMenuRadioGroup, ContextMenuRadioItem, ContextMenuSeparator,
// ContextMenuShortcut, ContextMenuSub, ContextMenuSubTrigger, ContextMenuSubContent.
import "./styles/overlays.css";
import type { ComponentProps, HTMLAttributes } from "react";
import { ContextMenu as MenuPrimitive } from "radix-ui";
import { Check, ChevronRight } from "@/components/icons-kobra";
import { cn } from "./_shared";
import { Shortcut } from "./kbd";
import { menuStyles } from "./dropdown-menu";

export function ContextMenu({ modal = true, ...props }: ComponentProps<typeof MenuPrimitive.Root>) {
  return <MenuPrimitive.Root data-slot="context-menu" modal={modal} {...props} />;
}

export function ContextMenuTrigger({ className, style, ...props }: ComponentProps<typeof MenuPrimitive.Trigger>) {
  return (
    <MenuPrimitive.Trigger
      data-slot="context-menu-trigger"
      className={cn("select-none", className)}
      style={{ WebkitTouchCallout: "none", ...style }}
      {...props}
    />
  );
}

export function ContextMenuPortal(props: ComponentProps<typeof MenuPrimitive.Portal>) {
  return <MenuPrimitive.Portal data-slot="context-menu-portal" {...props} />;
}

export function ContextMenuContent({ className, collisionPadding = 12, ...props }: ComponentProps<typeof MenuPrimitive.Content>) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Content
        data-slot="context-menu-content"
        collisionPadding={collisionPadding}
        className={cn(menuStyles.content, "max-h-(--radix-context-menu-content-available-height) w-56", className)}
        {...props}
      />
    </MenuPrimitive.Portal>
  );
}

export function ContextMenuGroup(props: ComponentProps<typeof MenuPrimitive.Group>) {
  return <MenuPrimitive.Group data-slot="context-menu-group" {...props} />;
}

export function ContextMenuLabel({ className, inset, ...props }: ComponentProps<typeof MenuPrimitive.Label> & { inset?: boolean }) {
  return <MenuPrimitive.Label data-slot="context-menu-label" className={cn(menuStyles.label(), inset && menuStyles.inset(), className)} {...props} />;
}

export interface ContextMenuItemProps extends ComponentProps<typeof MenuPrimitive.Item> {
  variant?: "default" | "destructive";
  inset?: boolean;
}

export function ContextMenuItem({ className, variant = "default", inset, ...props }: ContextMenuItemProps) {
  return (
    <MenuPrimitive.Item
      data-slot="context-menu-item"
      data-variant={variant}
      data-sound={variant === "destructive" ? "destructive" : "select"}
      className={cn(menuStyles.item(), variant === "destructive" && menuStyles.destructive, inset && menuStyles.inset(), className)}
      {...props}
    />
  );
}

function TrailingCheck() {
  return (
    <span aria-hidden className="ml-auto flex size-4 shrink-0 items-center justify-center pl-1">
      <MenuPrimitive.ItemIndicator className="flex animate-in duration-150 fade-in-0 zoom-in-50 motion-reduce:animate-none">
        <Check weight="bold" className="size-3.5 text-foreground" />
      </MenuPrimitive.ItemIndicator>
    </span>
  );
}

export function ContextMenuCheckboxItem({ className, children, ...props }: ComponentProps<typeof MenuPrimitive.CheckboxItem>) {
  return (
    <MenuPrimitive.CheckboxItem data-slot="context-menu-checkbox-item" data-sound="select" className={cn(menuStyles.item(), className)} {...props}>
      {children}
      <TrailingCheck />
    </MenuPrimitive.CheckboxItem>
  );
}

export function ContextMenuRadioGroup(props: ComponentProps<typeof MenuPrimitive.RadioGroup>) {
  return <MenuPrimitive.RadioGroup data-slot="context-menu-radio-group" {...props} />;
}

export function ContextMenuRadioItem({ className, children, ...props }: ComponentProps<typeof MenuPrimitive.RadioItem>) {
  return (
    <MenuPrimitive.RadioItem data-slot="context-menu-radio-item" data-sound="select" className={cn(menuStyles.item(), className)} {...props}>
      {children}
      <TrailingCheck />
    </MenuPrimitive.RadioItem>
  );
}

export function ContextMenuSeparator({ className, ...props }: ComponentProps<typeof MenuPrimitive.Separator>) {
  return <MenuPrimitive.Separator data-slot="context-menu-separator" className={cn(menuStyles.separator, className)} {...props} />;
}

/** `keys="mod+["` draws Kbd chips; children render as text. */
export function ContextMenuShortcut({ keys, className, children, ...props }: HTMLAttributes<HTMLSpanElement> & { keys?: string }) {
  return (
    <span data-slot="context-menu-shortcut" className={cn(menuStyles.shortcut, className)} {...props}>
      {keys ? <Shortcut keys={keys} size="sm" className="gap-0.5" /> : children}
    </span>
  );
}

export function ContextMenuSub(props: ComponentProps<typeof MenuPrimitive.Sub>) {
  return <MenuPrimitive.Sub data-slot="context-menu-sub" {...props} />;
}

export function ContextMenuSubTrigger({ className, inset, children, ...props }: ComponentProps<typeof MenuPrimitive.SubTrigger> & { inset?: boolean }) {
  return (
    <MenuPrimitive.SubTrigger data-slot="context-menu-sub-trigger" data-sound="select" className={cn(menuStyles.item(), inset && menuStyles.inset(), className)} {...props}>
      {children}
      <ChevronRight weight="bold" className="ml-auto size-3.5 text-muted-foreground" />
    </MenuPrimitive.SubTrigger>
  );
}

export function ContextMenuSubContent({ className, sideOffset = 4, collisionPadding = 12, ...props }: ComponentProps<typeof MenuPrimitive.SubContent>) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.SubContent
        data-slot="context-menu-sub-content"
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(menuStyles.content, "max-h-(--radix-context-menu-content-available-height)", className)}
        {...props}
      />
    </MenuPrimitive.Portal>
  );
}
