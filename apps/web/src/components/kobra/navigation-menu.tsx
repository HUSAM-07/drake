// Navigation Menu (Kobra): a site's top navigation. Built on Radix NavigationMenu: triggers open
// panels in one shared viewport that resizes between them and slides the content in from the side
// it came from; a tone pill follows the pointer (or focus) along the row. Eight parts:
// NavigationMenu, NavigationMenuList, NavigationMenuItem, NavigationMenuTrigger,
// NavigationMenuContent, NavigationMenuLink, NavigationMenuIndicator and NavigationMenuViewport.
// On phones (under 640px, or with `collapsed`) the same parts render as a Menu button over a
// disclosure list: each trigger expands its panel inline, so nothing depends on hover.
import { createContext, forwardRef, useCallback, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { NavigationMenu as NM } from "radix-ui";
import { ChevronDown, Menu, X } from "@/components/icons-kobra";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";

const Mobile = createContext(false);
/** Links inside a panel don't take the top-row trigger look. */
const InPanel = createContext(false);
const ItemOpen = createContext<{ open: boolean; toggle: () => void; id: string } | null>(null);

function useNarrow(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export interface NavigationMenuProps extends ComponentPropsWithoutRef<typeof NM.Root> {
  /** Force the phone layout (true) or the desktop one (false); by default it follows the width. */
  collapsed?: boolean;
  /** Label for the phone layout's Menu button. */
  menuLabel?: string;
}

export function NavigationMenu({ collapsed, menuLabel = "Menu", className, children, ...props }: NavigationMenuProps) {
  const narrow = useNarrow("(max-width: 639px)");
  const mobile = collapsed ?? narrow;
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  const panelId = useId();

  if (mobile) {
    return (
      <Mobile.Provider value>
        <nav data-slot="navigation-menu" data-collapsed aria-label={props["aria-label"] ?? "Main"} className={cn("relative w-full max-w-sm", className)}>
          <button
            type="button"
            data-sound={open ? "close" : "open"}
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((o) => !o)}
            className="inline-flex h-9 items-center gap-2 rounded-full px-3 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/25"
          >
            {open ? <X className="size-4" /> : <Menu className="size-4" />}
            {menuLabel}
          </button>
          <AnimatePresence initial={false}>
            {open && (
              <motion.div
                id={panelId}
                key="panel"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: reduced ? 0 : DUR.base, ease: EASE }}
                className="mt-2 overflow-hidden rounded-xl bg-popover shadow-flyout"
              >
                <div className="max-h-[70vh] overflow-y-auto p-1.5">{children}</div>
              </motion.div>
            )}
          </AnimatePresence>
        </nav>
      </Mobile.Provider>
    );
  }

  return (
    <NM.Root data-slot="navigation-menu" className={cn("group/navigation-menu relative flex max-w-max flex-1 items-center justify-center", className)} {...props}>
      {children}
      <NavigationMenuViewport />
    </NM.Root>
  );
}

type Pill = { x: number; y: number; w: number; h: number };

export const NavigationMenuList = forwardRef<HTMLUListElement, ComponentPropsWithoutRef<typeof NM.List>>(function NavigationMenuList({ className, children, onPointerOver, onPointerLeave, onFocus, ...props }, ref) {
  const mobile = useContext(Mobile);
  const list = useRef<HTMLUListElement | null>(null);
  const [pill, setPill] = useState<Pill | null>(null);
  const [shown, setShown] = useState(false);
  const inside = useRef(false);

  const moveTo = useCallback((el: HTMLElement) => {
    const l = list.current;
    if (!l) return;
    const a = l.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    setPill({ x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height });
    setShown(true);
  }, []);

  const under = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('[data-slot="navigation-menu-trigger"],[data-slot="navigation-menu-link"]') : null);

  const settle = useCallback(() => {
    const open = list.current?.querySelector<HTMLElement>('[data-slot="navigation-menu-trigger"][data-state="open"]');
    if (open) moveTo(open);
    else setShown(false);
  }, [moveTo]);

  // When a panel closes (Esc, click outside), let the pill follow.
  useEffect(() => {
    const l = list.current;
    if (!l || mobile) return;
    const mo = new MutationObserver(() => !inside.current && settle());
    mo.observe(l, { subtree: true, attributes: true, attributeFilter: ["data-state"] });
    return () => mo.disconnect();
  }, [settle, mobile]);

  if (mobile) {
    return (
      <ul data-slot="navigation-menu-list" className={cn("flex flex-col gap-0.5", className)}>
        {children}
      </ul>
    );
  }

  return (
    <NM.List
      ref={(el) => {
        list.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      data-slot="navigation-menu-list"
      className={cn("relative flex flex-1 list-none items-center justify-center gap-1", className)}
      onPointerOver={(e) => {
        inside.current = true;
        const el = under(e.target);
        if (el && list.current?.contains(el)) moveTo(el);
        onPointerOver?.(e);
      }}
      onPointerLeave={(e) => {
        inside.current = false;
        settle();
        onPointerLeave?.(e);
      }}
      onFocus={(e) => {
        const el = under(e.target);
        if (el) moveTo(el);
        onFocus?.(e);
      }}
      {...props}
    >
      {pill && (
        <span
          aria-hidden
          data-slot="navigation-menu-pill"
          className={cn("pointer-events-none absolute top-0 left-0 rounded-full bg-accent motion-reduce:transition-none", shown ? "transition-[transform,width,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]" : "transition-opacity duration-150")}
          style={{ transform: `translate(${pill.x}px, ${pill.y}px)`, width: pill.w, height: pill.h, opacity: shown ? 1 : 0 }}
        />
      )}
      {children}
    </NM.List>
  );
});

export function NavigationMenuItem({ className, children, ...props }: ComponentPropsWithoutRef<typeof NM.Item>) {
  const mobile = useContext(Mobile);
  const [open, setOpen] = useState(false);
  const id = useId();
  if (mobile) {
    return (
      <ItemOpen.Provider value={{ open, toggle: () => setOpen((o) => !o), id }}>
        <li data-slot="navigation-menu-item" data-state={open ? "open" : "closed"} className={cn("list-none", className)}>
          {children}
        </li>
      </ItemOpen.Provider>
    );
  }
  return (
    <NM.Item data-slot="navigation-menu-item" className={cn("relative", className)} {...props}>
      {children}
    </NM.Item>
  );
}

export const navigationMenuTriggerStyle =
  "relative z-[1] inline-flex h-9 w-max items-center justify-center gap-1 rounded-full px-3 text-sm font-medium text-foreground-2 outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 data-[state=open]:text-foreground disabled:pointer-events-none disabled:opacity-45";

export function NavigationMenuTrigger({ className, children, ...props }: ComponentPropsWithoutRef<typeof NM.Trigger>) {
  const mobile = useContext(Mobile);
  const item = useContext(ItemOpen);
  if (mobile && item) {
    return (
      <button
        type="button"
        data-slot="navigation-menu-trigger"
        data-sound={item.open ? "close" : "open"}
        aria-expanded={item.open}
        aria-controls={item.id}
        onClick={item.toggle}
        className={cn("flex h-10 w-full items-center justify-between rounded-lg px-3 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/25", className)}
      >
        {children}
        <ChevronDown weight="bold" className={cn("size-3.5 text-muted-foreground transition-transform duration-250 motion-reduce:transition-none", item.open && "rotate-180")} />
      </button>
    );
  }
  return (
    <NM.Trigger data-slot="navigation-menu-trigger" data-sound="open" className={cn(navigationMenuTriggerStyle, "group", className)} {...props}>
      {children}
      <ChevronDown weight="bold" aria-hidden className="relative top-px size-3 text-muted-foreground transition-transform duration-250 group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
    </NM.Trigger>
  );
}

export function NavigationMenuContent({ className, children, ...props }: ComponentPropsWithoutRef<typeof NM.Content>) {
  const mobile = useContext(Mobile);
  const item = useContext(ItemOpen);
  const reduced = useReducedMotion();
  if (mobile && item) {
    return (
      <AnimatePresence initial={false}>
        {item.open && (
          <motion.div
            id={item.id}
            data-slot="navigation-menu-content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduced ? 0 : DUR.base, ease: EASE }}
            className="overflow-hidden"
          >
            <div className={cn("px-1 pt-1 pb-2 [&_.grid]:grid-cols-1! [&_[data-slot=navigation-menu-featured]]:hidden [&>*]:w-full!", className)}>
              <InPanel.Provider value>{children}</InPanel.Provider>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    );
  }
  return (
    <NM.Content
      data-slot="navigation-menu-content"
      className={cn(
        "top-0 left-0 w-full p-2 md:absolute md:w-auto",
        "data-[motion^=from-]:animate-in data-[motion^=from-]:fade-in data-[motion^=to-]:animate-out data-[motion^=to-]:fade-out",
        "data-[motion=from-end]:slide-in-from-right-12 data-[motion=from-start]:slide-in-from-left-12 data-[motion=to-end]:slide-out-to-right-12 data-[motion=to-start]:slide-out-to-left-12",
        "motion-reduce:animate-none!",
        className,
      )}
      {...props}
    >
      <InPanel.Provider value>{children}</InPanel.Provider>
    </NM.Content>
  );
}

export interface NavigationMenuLinkProps extends ComponentPropsWithoutRef<typeof NM.Link> {
  /** A row with a title and a line of description (panel links), instead of a bare top-level link. */
  title?: string;
  description?: ReactNode;
  icon?: ReactNode;
}

export function NavigationMenuLink({ className, title, description, icon, children, ...props }: NavigationMenuLinkProps) {
  const mobile = useContext(Mobile);
  const panel = useContext(InPanel);
  const inPanel = title !== undefined || description !== undefined;
  const body = inPanel ? (
    <>
      {icon && <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground-2 [&_svg]:size-4">{icon}</span>}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">{title}</span>
        {description && <span className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">{description}</span>}
      </span>
      {children}
    </>
  ) : (
    children
  );
  const classes = cn(
    inPanel
      ? "flex items-start gap-3 rounded-lg p-2.5 outline-none transition-colors duration-150 hover:bg-accent focus-visible:bg-accent focus-visible:ring-3 focus-visible:ring-ring/25"
      : panel
        ? "rounded-lg outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/25"
        : mobile
        ? "flex h-10 items-center rounded-lg px-3 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/25"
        : navigationMenuTriggerStyle,
    className,
  );
  if (mobile) {
    const { asChild: _a, active, onSelect: _s, ...rest } = props as typeof props & { onSelect?: unknown };
    return (
      <a data-slot="navigation-menu-link" data-sound="select" data-active={active || undefined} aria-current={active ? "page" : undefined} className={classes} {...rest}>
        {body}
      </a>
    );
  }
  return (
    <NM.Link data-slot="navigation-menu-link" data-sound="select" className={classes} {...props}>
      {body}
    </NM.Link>
  );
}

export function NavigationMenuViewport({ className, ...props }: ComponentPropsWithoutRef<typeof NM.Viewport>) {
  return (
    <div className="absolute top-full left-0 isolate z-50 flex justify-center">
      <NM.Viewport
        data-slot="navigation-menu-viewport"
        className={cn(
          "relative mt-2 h-(--radix-navigation-menu-viewport-height) w-full origin-top overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-flyout md:w-(--radix-navigation-menu-viewport-width)",
          "transition-[width,height] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          "data-[state=open]:animate-in data-[state=open]:fade-in data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out data-[state=closed]:zoom-out-95 motion-reduce:animate-none!",
          className,
        )}
        {...props}
      />
    </div>
  );
}

export function NavigationMenuIndicator({ className, ...props }: ComponentPropsWithoutRef<typeof NM.Indicator>) {
  const mobile = useContext(Mobile);
  if (mobile) return null;
  return (
    <NM.Indicator data-slot="navigation-menu-indicator" className={cn("top-full z-[1] flex h-1.5 items-end justify-center overflow-hidden data-[state=hidden]:animate-out data-[state=hidden]:fade-out data-[state=visible]:animate-in data-[state=visible]:fade-in", className)} {...props}>
      <div className="relative top-[60%] size-2 rotate-45 rounded-tl-sm bg-border" />
    </NM.Indicator>
  );
}
