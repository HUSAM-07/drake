// Menubar (Kobra): a persistent horizontal application menu, like a desktop app's File / Edit /
// View. Built on Radix Menubar, so arrow keys move between menus and through items, typing
// jumps to an item, Esc closes, and submenus open with → (← in RTL). Ships the 16 parts: the bar,
// menus and triggers, content, items (with a destructive variant and inset), checkbox and radio
// items, labels, separators, shortcuts, groups, portals and submenus. The menu surface and row
// styles are exported (menuSurfaceClass, menuItemClass) for other menus in this folder.
import type { ComponentProps } from "react";
import { Menubar as MenubarPrimitive } from "radix-ui";
import { Check, ChevronRight } from "@/components/icons-kobra";
import { cn } from "./_shared";

/** A floating menu: popover surface, hairline, flyout shadow, a short fade-and-scale in. */
export const menuSurfaceClass = cn(
  "z-50 min-w-48 overflow-x-hidden overflow-y-auto rounded-xl bg-popover p-1 text-popover-foreground shadow-flyout outline-none",
  "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
  "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
  "data-[side=bottom]:slide-in-from-top-1 data-[side=top]:slide-in-from-bottom-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1",
  "motion-reduce:zoom-in-100 motion-reduce:zoom-out-100 motion-reduce:slide-in-from-top-0 motion-reduce:slide-in-from-left-0 motion-reduce:slide-in-from-right-0 motion-reduce:slide-in-from-bottom-0",
);

/** A menu row: highlighted on focus (keyboard or pointer), dimmed when disabled. */
export const menuItemClass = cn(
  "relative flex min-h-8 cursor-default items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-foreground outline-none select-none",
  "data-[highlighted]:bg-accent data-[disabled]:pointer-events-none data-[disabled]:opacity-45",
  "data-[inset]:ps-8 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground",
  "data-[variant=destructive]:text-destructive data-[variant=destructive]:data-[highlighted]:bg-destructive-subtle data-[variant=destructive]:[&_svg]:text-destructive",
);

export function Menubar({ className, ...props }: ComponentProps<typeof MenubarPrimitive.Root>) {
  return (
    <MenubarPrimitive.Root
      data-slot="menubar"
      className={cn("flex h-9 w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-lg bg-background p-[3px] k-raise [scrollbar-width:none]", className)}
      {...props}
    />
  );
}

export function MenubarMenu(props: ComponentProps<typeof MenubarPrimitive.Menu>) {
  return <MenubarPrimitive.Menu data-slot="menubar-menu" {...props} />;
}

export function MenubarGroup(props: ComponentProps<typeof MenubarPrimitive.Group>) {
  return <MenubarPrimitive.Group data-slot="menubar-group" {...props} />;
}

export function MenubarPortal(props: ComponentProps<typeof MenubarPrimitive.Portal>) {
  return <MenubarPrimitive.Portal data-slot="menubar-portal" {...props} />;
}

export function MenubarRadioGroup(props: ComponentProps<typeof MenubarPrimitive.RadioGroup>) {
  return <MenubarPrimitive.RadioGroup data-slot="menubar-radio-group" {...props} />;
}

export function MenubarTrigger({ className, ...props }: ComponentProps<typeof MenubarPrimitive.Trigger>) {
  return (
    <MenubarPrimitive.Trigger
      data-slot="menubar-trigger"
      data-sound="open"
      className={cn(
        "flex h-full shrink-0 items-center rounded-md px-2 text-sm font-medium text-foreground outline-none select-none transition-colors duration-150",
        "hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring/25 data-[state=open]:bg-accent data-[disabled]:opacity-45",
        className,
      )}
      {...props}
    />
  );
}

export function MenubarContent({ className, align = "start", alignOffset = -4, sideOffset = 8, collisionPadding = 8, ...props }: ComponentProps<typeof MenubarPrimitive.Content>) {
  return (
    <MenubarPortal>
      <MenubarPrimitive.Content
        data-slot="menubar-content"
        align={align}
        alignOffset={alignOffset}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(menuSurfaceClass, "max-h-(--radix-menubar-content-available-height) origin-(--radix-menubar-content-transform-origin) min-w-56", className)}
        {...props}
      />
    </MenubarPortal>
  );
}

export function MenubarItem({ className, inset, variant = "default", ...props }: ComponentProps<typeof MenubarPrimitive.Item> & { inset?: boolean; variant?: "default" | "destructive" }) {
  return (
    <MenubarPrimitive.Item
      data-slot="menubar-item"
      data-inset={inset || undefined}
      data-variant={variant}
      data-sound={variant === "destructive" ? "destructive" : "select"}
      className={cn(menuItemClass, className)}
      {...props}
    />
  );
}

export function MenubarCheckboxItem({ className, children, ...props }: ComponentProps<typeof MenubarPrimitive.CheckboxItem>) {
  return (
    <MenubarPrimitive.CheckboxItem data-slot="menubar-checkbox-item" data-sound="select" className={cn(menuItemClass, "ps-8", className)} {...props}>
      <span className="pointer-events-none absolute start-2 flex size-4 items-center justify-center">
        <MenubarPrimitive.ItemIndicator>
          <Check weight="bold" className="size-3.5 text-foreground" />
        </MenubarPrimitive.ItemIndicator>
      </span>
      {children}
    </MenubarPrimitive.CheckboxItem>
  );
}

export function MenubarRadioItem({ className, children, ...props }: ComponentProps<typeof MenubarPrimitive.RadioItem>) {
  return (
    <MenubarPrimitive.RadioItem data-slot="menubar-radio-item" data-sound="select" className={cn(menuItemClass, "ps-8", className)} {...props}>
      <span className="pointer-events-none absolute start-2 flex size-4 items-center justify-center">
        <MenubarPrimitive.ItemIndicator>
          <span className="block size-1.5 rounded-full bg-foreground" />
        </MenubarPrimitive.ItemIndicator>
      </span>
      {children}
    </MenubarPrimitive.RadioItem>
  );
}

export function MenubarLabel({ className, inset, ...props }: ComponentProps<typeof MenubarPrimitive.Label> & { inset?: boolean }) {
  return <MenubarPrimitive.Label data-slot="menubar-label" data-inset={inset || undefined} className={cn("px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground data-[inset]:ps-8", className)} {...props} />;
}

export function MenubarSeparator({ className, ...props }: ComponentProps<typeof MenubarPrimitive.Separator>) {
  return <MenubarPrimitive.Separator data-slot="menubar-separator" className={cn("-mx-1 my-1 h-px bg-border", className)} {...props} />;
}

export function MenubarShortcut({ className, ...props }: ComponentProps<"span">) {
  return <span data-slot="menubar-shortcut" className={cn("ms-auto ps-4 font-sans text-xs tracking-wide text-tertiary", className)} {...props} />;
}

export function MenubarSub(props: ComponentProps<typeof MenubarPrimitive.Sub>) {
  return <MenubarPrimitive.Sub data-slot="menubar-sub" {...props} />;
}

export function MenubarSubTrigger({ className, inset, children, ...props }: ComponentProps<typeof MenubarPrimitive.SubTrigger> & { inset?: boolean }) {
  return (
    <MenubarPrimitive.SubTrigger data-slot="menubar-sub-trigger" data-inset={inset || undefined} className={cn(menuItemClass, "data-[state=open]:bg-accent", className)} {...props}>
      {children}
      <ChevronRight className="ms-auto size-3.5 rtl:-scale-x-100" />
    </MenubarPrimitive.SubTrigger>
  );
}

export function MenubarSubContent({ className, collisionPadding = 8, ...props }: ComponentProps<typeof MenubarPrimitive.SubContent>) {
  return (
    <MenubarPortal>
      <MenubarPrimitive.SubContent
        data-slot="menubar-sub-content"
        collisionPadding={collisionPadding}
        className={cn(menuSurfaceClass, "origin-(--radix-menubar-content-transform-origin)", className)}
        {...props}
      />
    </MenubarPortal>
  );
}
