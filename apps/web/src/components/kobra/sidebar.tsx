// Sidebar (Kobra): a composable application sidebar, 23 parts plus useSidebar().
//
// SidebarProvider owns the state (open / defaultOpen / onOpenChange, the drawer on phones, the
// width when `resizable` between minWidth and maxWidth) and the animation switches; ⌘B / Ctrl+B
// toggles it. It measures its own width, so below `mobileBreakpoint` the sidebar becomes a drawer
// over an overlay scrim (focus-trapped, Esc closes), wherever the provider sits.
// Sidebar takes the look: `side` left / right (logical, so it mirrors in RTL), `variant` sidebar
// (flush, a hairline) / floating (an inset rounded panel) / inset (the content becomes the
// rounded panel), `collapsible` offcanvas (slides away) / icon (folds to an icon column, with a
// tooltip that glides between items) / none, a `rail` of icons for the double layout, `sections`
// grouped / collapsible / off, and the `activeLine` and `filledIcons` touches.
// Parts: SidebarProvider, Sidebar, SidebarTrigger, SidebarRail (click to toggle, drag to resize),
// SidebarInset, SidebarInput, SidebarHeader, SidebarFooter, SidebarSeparator, SidebarContent,
// SidebarGroup, SidebarGroupLabel, SidebarGroupAction, SidebarGroupContent, SidebarMenu,
// SidebarMenuItem, SidebarMenuButton (`render`, isActive, icon, tooltip), SidebarMenuAction,
// SidebarMenuBadge, SidebarMenuSkeleton, SidebarMenuSub, SidebarMenuSubItem, SidebarMenuSubButton.
// Put Sidebar before SidebarInset in the provider (the inset variant styles off it).
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ElementType,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, PanelRight } from "@/components/icons-kobra";
import { cn, DUR, EASE, morphSpring, renderElement, useControllableState, useReducedMotion, type RenderProp } from "./_shared";

// ---------------------------------------------------------------- provider

export interface SidebarAnimations {
  /** Width eases when the sidebar opens and closes. */
  collapse: boolean;
  /** The active item's tone slides from item to item. */
  highlight: boolean;
  /** The active line slides from item to item. */
  activeLine: boolean;
  /** Items sink slightly when pressed. */
  press: boolean;
  /** One tooltip glides between items in the icon column. */
  tooltips: boolean;
  /** Collapsible sections fold with a height animation. */
  folding: boolean;
  /** The team switcher's menu and name animate. */
  teamSwitch: boolean;
}

const ALL_ON: SidebarAnimations = { collapse: true, highlight: true, activeLine: true, press: true, tooltips: true, folding: true, teamSwitch: true };

interface Tip {
  label: string;
  top: number;
  x: number;
  side: "left" | "right";
}

interface SidebarContextValue {
  state: "expanded" | "collapsed";
  open: boolean;
  setOpen: (open: boolean) => void;
  openMobile: boolean;
  setOpenMobile: (open: boolean) => void;
  isMobile: boolean;
  toggleSidebar: () => void;
  width: number;
  setWidth: (w: number) => void;
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
  resizable: boolean;
  resizing: boolean;
  setResizing: (r: boolean) => void;
  animations: SidebarAnimations;
  reduced: boolean;
  root: HTMLDivElement | null;
  showTip: (label: string, target: HTMLElement) => void;
  hideTip: () => void;
}

const SidebarContext = createContext<SidebarContextValue | null>(null);

export function useSidebar() {
  const ctx = useContext(SidebarContext);
  if (!ctx) throw new Error("useSidebar must be used inside SidebarProvider");
  return ctx;
}

export interface SidebarProviderProps extends ComponentProps<"div"> {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Expanded panel width in px (controlled); see defaultWidth. */
  width?: number;
  defaultWidth?: number;
  onWidthChange?: (width: number) => void;
  resizable?: boolean;
  minWidth?: number;
  maxWidth?: number;
  animations?: Partial<SidebarAnimations>;
  /** Below this provider width (px) the sidebar becomes a drawer. */
  mobileBreakpoint?: number;
  /** The ⌘ / Ctrl shortcut key; null turns it off. */
  shortcut?: string | null;
}

export function SidebarProvider({
  open: openProp,
  defaultOpen = true,
  onOpenChange,
  width: widthProp,
  defaultWidth = 256,
  onWidthChange,
  resizable = false,
  minWidth = 200,
  maxWidth = 360,
  animations: animationsProp,
  mobileBreakpoint = 640,
  shortcut = "b",
  className,
  style,
  children,
  ...props
}: SidebarProviderProps) {
  const reduced = !!useReducedMotion();
  const [open, setOpen] = useControllableState({ value: openProp, defaultValue: defaultOpen, onChange: onOpenChange });
  const [width, setWidthRaw] = useControllableState({ value: widthProp, defaultValue: defaultWidth, onChange: onWidthChange });
  const [openMobile, setOpenMobile] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const tipTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!root) return;
    const ro = new ResizeObserver(([entry]) => setIsMobile((entry?.contentRect.width ?? 1000) < mobileBreakpoint));
    ro.observe(root);
    return () => ro.disconnect();
  }, [root, mobileBreakpoint]);
  useEffect(() => {
    if (!isMobile) setOpenMobile(false);
  }, [isMobile]);

  const toggleSidebar = useCallback(() => (isMobile ? setOpenMobile((o) => !o) : setOpen((o) => !o)), [isMobile, setOpen]);

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() !== shortcut.toLowerCase() || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable=true]")) return;
      e.preventDefault();
      toggleSidebar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut, toggleSidebar]);

  const setWidth = useCallback((w: number) => setWidthRaw(Math.round(Math.min(maxWidth, Math.max(minWidth, w)))), [setWidthRaw, minWidth, maxWidth]);
  useEffect(() => {
    if (width < minWidth || width > maxWidth) setWidth(width);
  }, [width, minWidth, maxWidth, setWidth]);

  const showTip = useCallback(
    (label: string, target: HTMLElement) => {
      if (!root) return;
      window.clearTimeout(tipTimer.current);
      const r = target.getBoundingClientRect();
      const box = root.getBoundingClientRect();
      const bar = target.closest<HTMLElement>("[data-slot=sidebar]")?.getBoundingClientRect() ?? r;
      const onLeft = bar.left + bar.width / 2 < box.left + box.width / 2;
      setTip({ label, top: r.top - box.top + r.height / 2, x: onLeft ? bar.right - box.left + 8 : box.right - bar.left + 8, side: onLeft ? "left" : "right" });
    },
    [root],
  );
  const hideTip = useCallback(() => {
    window.clearTimeout(tipTimer.current);
    tipTimer.current = window.setTimeout(() => setTip(null), 90);
  }, []);
  useEffect(() => () => window.clearTimeout(tipTimer.current), []);
  useEffect(() => {
    if (open || isMobile) setTip(null);
  }, [open, isMobile]);

  const animations = useMemo(() => {
    const merged = { ...ALL_ON, ...animationsProp };
    if (!reduced) return merged;
    // Reduced motion: keep fades, drop movement.
    return { ...merged, collapse: false, highlight: false, activeLine: false, press: false, folding: false };
  }, [animationsProp, reduced]);

  const value = useMemo<SidebarContextValue>(
    () => ({
      state: open ? "expanded" : "collapsed",
      open,
      setOpen,
      openMobile,
      setOpenMobile,
      isMobile,
      toggleSidebar,
      width,
      setWidth,
      defaultWidth,
      minWidth,
      maxWidth,
      resizable,
      resizing,
      setResizing,
      animations,
      reduced,
      root,
      showTip,
      hideTip,
    }),
    [open, setOpen, openMobile, isMobile, toggleSidebar, width, setWidth, defaultWidth, minWidth, maxWidth, resizable, resizing, animations, reduced, root, showTip, hideTip],
  );

  return (
    <SidebarContext.Provider value={value}>
      <div
        ref={setRoot}
        data-slot="sidebar-wrapper"
        data-mobile={isMobile || undefined}
        className={cn("group/sidebar-wrapper relative isolate flex size-full min-h-0 min-w-0 overflow-hidden bg-background has-[>[data-variant=inset]]:bg-card", className)}
        style={style}
        {...props}
      >
        {children}
        <AnimatePresence>
          {tip && !open && !isMobile && (
            <motion.div
              key="sidebar-tip"
              aria-hidden
              className="pointer-events-none absolute z-50 rounded-md bg-primary px-2 py-1 text-xs font-medium whitespace-nowrap text-primary-foreground"
              style={tip.side === "left" ? { left: tip.x } : { right: tip.x }}
              initial={{ opacity: 0, top: tip.top, y: "-50%", x: tip.side === "left" ? -4 : 4 }}
              animate={{ opacity: 1, top: tip.top, y: "-50%", x: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: DUR.fast, ease: EASE, top: animations.tooltips && !reduced ? morphSpring : { duration: 0 } }}
            >
              {tip.label}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </SidebarContext.Provider>
  );
}

// ---------------------------------------------------------------- sidebar

type Side = "left" | "right";
type Variant = "sidebar" | "floating" | "inset";
type Collapsible = "offcanvas" | "icon" | "none";
type Sections = "grouped" | "collapsible" | "off";

interface SidebarConfig {
  side: Side;
  variant: Variant;
  collapsible: Collapsible;
  sections: Sections;
  activeLine: boolean;
  filledIcons: boolean;
  /** Folded to the icon column right now (never in the drawer). */
  iconOnly: boolean;
  highlightId: string;
  lineId: string;
}

const ConfigContext = createContext<SidebarConfig>({
  side: "left",
  variant: "sidebar",
  collapsible: "offcanvas",
  sections: "grouped",
  activeLine: false,
  filledIcons: false,
  iconOnly: false,
  highlightId: "",
  lineId: "",
});

const ICON_COLUMN = 48;

export interface SidebarProps extends ComponentProps<"div"> {
  side?: Side;
  variant?: Variant;
  collapsible?: Collapsible;
  sections?: Sections;
  /** A bar on the active item's edge. */
  activeLine?: boolean;
  /** The active item's icon switches to the filled weight. */
  filledIcons?: boolean;
  /** An icon rail beside the panel (the double layout); it stays when the panel folds away. */
  rail?: ReactNode;
  /** Name for the drawer on phones. */
  label?: string;
  /** Draw the edge rail (click to toggle, drag to resize). On by default. */
  withRail?: boolean;
}

export function Sidebar({
  side = "left",
  variant = "sidebar",
  collapsible = "offcanvas",
  sections = "grouped",
  activeLine = false,
  filledIcons = false,
  rail,
  label = "Sidebar",
  withRail = true,
  className,
  children,
  ...props
}: SidebarProps) {
  const { state, isMobile, openMobile, setOpenMobile, width, resizing, animations, root } = useSidebar();
  const id = useId();
  const collapsed = state === "collapsed" && collapsible !== "none";
  const base = { side, variant, collapsible, sections, activeLine, filledIcons, highlightId: `sb-hl-${id}`, lineId: `sb-line-${id}` };

  const surface = cn(
    "flex h-full min-h-0 w-full flex-col overflow-hidden bg-card text-foreground",
    variant === "floating" && "rounded-xl ring-1 ring-border shadow-card",
    variant === "sidebar" && (side === "left" ? "border-e border-border" : "border-s border-border"),
  );

  const railColumn = rail ? (
    <div data-slot="sidebar-rail-column" className="flex w-12 shrink-0 flex-col items-center gap-1 border-e border-border-faint py-2">
      {rail}
    </div>
  ) : null;

  if (isMobile) {
    return (
      <DialogPrimitive.Root open={openMobile} onOpenChange={setOpenMobile}>
        <DialogPrimitive.Portal container={root ?? undefined}>
          <DialogPrimitive.Overlay className="absolute inset-0 z-40 bg-overlay data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content
            data-slot="sidebar"
            data-mobile="true"
            data-side={side}
            aria-describedby={undefined}
            className={cn(
              "absolute inset-y-2 z-50 flex w-[min(85%,288px)] overflow-hidden rounded-2xl bg-card shadow-flyout outline-none",
              side === "left" ? "start-2" : "end-2",
              "duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)] data-[state=open]:animate-in data-[state=closed]:animate-out",
              side === "left" ? "data-[state=open]:slide-in-from-start data-[state=closed]:slide-out-to-start" : "data-[state=open]:slide-in-from-end data-[state=closed]:slide-out-to-end",
              "motion-reduce:data-[state=open]:fade-in-0 motion-reduce:data-[state=closed]:fade-out-0 motion-reduce:slide-in-from-start-0 motion-reduce:slide-out-to-start-0 motion-reduce:slide-in-from-end-0 motion-reduce:slide-out-to-end-0",
            )}
          >
            <DialogPrimitive.Title className="sr-only">{label}</DialogPrimitive.Title>
            <ConfigContext.Provider value={{ ...base, variant: "sidebar", iconOnly: false }}>
              {railColumn}
              <div className="flex min-w-0 flex-1 flex-col">{children}</div>
            </ConfigContext.Provider>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    );
  }

  const pad = variant === "floating" ? 16 : 0;
  const railW = rail ? ICON_COLUMN : 0;
  const expanded = railW + width + pad;
  const folded = collapsible === "offcanvas" ? 0 : ICON_COLUMN + pad;
  const outerWidth = collapsed ? folded : expanded;
  const iconOnly = collapsed && collapsible === "icon";
  const animate = animations.collapse && !resizing;

  return (
    <ConfigContext.Provider value={{ ...base, iconOnly }}>
      <aside
        data-slot="sidebar"
        data-state={state}
        data-collapsible={collapsed ? collapsible : ""}
        data-variant={variant}
        data-side={side}
        data-layout={rail ? "double" : "single"}
        aria-label={label}
        className={cn("peer group/sidebar relative h-full shrink-0 text-sm", side === "right" && "order-last", animate && "transition-[width] duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)]", className)}
        style={{ width: outerWidth }}
        {...props}
      >
        <div
          data-slot="sidebar-container"
          className={cn("absolute inset-y-0 flex", variant === "floating" && "p-2", collapsible === "offcanvas" ? (side === "left" ? "end-0" : "start-0") : "inset-x-0", collapsed && collapsible === "offcanvas" && "invisible")}
          // Offcanvas: slide out, then hide from keyboard and screen readers once it's gone.
          style={collapsible === "offcanvas" ? { width: expanded, transition: animate && collapsed ? "visibility 0s linear 250ms" : undefined } : undefined}
        >
          <div className={cn(surface, "flex-row")}>
            {railColumn}
            <div data-slot="sidebar-panel" className={cn("flex min-w-0 flex-1 flex-col", rail && iconOnly && "invisible")}>
              {children}
            </div>
          </div>
        </div>
        {withRail && collapsible !== "none" && <SidebarRail />}
      </aside>
    </ConfigContext.Provider>
  );
}

/** Read the sidebar's look from inside it (side, collapsed to icons…). */
export function useSidebarConfig() {
  return useContext(ConfigContext);
}

// ---------------------------------------------------------------- frame parts

export function SidebarTrigger({ className, onClick, children, ...props }: ComponentProps<"button">) {
  const { toggleSidebar, open, openMobile, isMobile } = useSidebar();
  return (
    <button
      type="button"
      data-slot="sidebar-trigger"
      data-sound={open ? "close" : "open"}
      aria-label="Toggle sidebar"
      aria-expanded={isMobile ? openMobile : open}
      onClick={(e) => {
        onClick?.(e);
        toggleSidebar();
      }}
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-[color,background-color,transform] duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 active:scale-95 motion-reduce:active:scale-100",
        className,
      )}
      {...props}
    >
      {children ?? <PanelRight className="size-4 -scale-x-100 rtl:scale-x-100" />}
    </button>
  );
}

/**
 * The sidebar's edge: click to toggle; with `resizable` on the provider, drag (or arrow keys) to
 * resize, double-click to restore the default width. Sidebar draws one unless withRail={false}.
 */
export function SidebarRail({ className, ...props }: ComponentProps<"div">) {
  const { toggleSidebar, resizable, width, setWidth, defaultWidth, minWidth, maxWidth, setResizing, state } = useSidebar();
  const { side } = useSidebarConfig();
  const canResize = resizable && state === "expanded";

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const bar = el.closest<HTMLElement>("[data-slot=sidebar]");
    const wrap = el.closest<HTMLElement>("[data-slot=sidebar-wrapper]");
    if (!bar || !wrap) return;
    el.setPointerCapture(e.pointerId);
    const b = bar.getBoundingClientRect();
    const w = wrap.getBoundingClientRect();
    const onLeft = b.left + b.width / 2 < w.left + w.width / 2;
    const startX = e.clientX;
    const startW = width;
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) < 4) return;
      if (!canResize) return;
      if (!moved) {
        moved = true;
        setResizing(true);
        document.body.style.cursor = "col-resize";
      }
      setWidth(startW + (onLeft ? dx : -dx));
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      if (moved) {
        setResizing(false);
        document.body.style.cursor = "";
      } else toggleSidebar();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const outward = (side === "left") !== rtl ? "ArrowRight" : "ArrowLeft";
    const inward = outward === "ArrowRight" ? "ArrowLeft" : "ArrowRight";
    const step = e.shiftKey ? 32 : 8;
    if (e.key === "Enter" || e.key === " ") toggleSidebar();
    else if (canResize && e.key === outward) setWidth(width + step);
    else if (canResize && e.key === inward) setWidth(width - step);
    else if (canResize && e.key === "Home") setWidth(minWidth);
    else if (canResize && e.key === "End") setWidth(maxWidth);
    else return;
    e.preventDefault();
  };

  return (
    <div
      data-slot="sidebar-rail"
      role={canResize ? "separator" : "button"}
      tabIndex={canResize ? 0 : -1}
      aria-label={canResize ? "Resize sidebar" : "Toggle sidebar"}
      aria-orientation={canResize ? "vertical" : undefined}
      aria-valuenow={canResize ? width : undefined}
      aria-valuemin={canResize ? minWidth : undefined}
      aria-valuemax={canResize ? maxWidth : undefined}
      title={canResize ? "Drag to resize, click to collapse" : "Click to toggle"}
      onPointerDown={down}
      onKeyDown={keys}
      onDoubleClick={() => canResize && setWidth(defaultWidth)}
      className={cn(
        "group/rail absolute inset-y-0 z-20 hidden w-3 touch-none outline-none sm:flex",
        side === "left" ? "-end-1.5" : "-start-1.5",
        canResize ? "cursor-col-resize" : state === "expanded" ? (side === "left" ? "cursor-w-resize" : "cursor-e-resize") : side === "left" ? "cursor-e-resize" : "cursor-w-resize",
        "after:absolute after:inset-y-0 after:start-1/2 after:w-0.5 after:-translate-x-1/2 after:rounded-full after:transition-colors after:duration-150 hover:after:bg-strong focus-visible:after:bg-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarInset({ className, ...props }: ComponentProps<"main">) {
  return (
    <main
      data-slot="sidebar-inset"
      className={cn(
        "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background",
        "peer-data-[variant=inset]:m-2 peer-data-[variant=inset]:rounded-xl peer-data-[variant=inset]:ring-1 peer-data-[variant=inset]:ring-border",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarInput({ className, ...props }: ComponentProps<"input">) {
  const { iconOnly } = useSidebarConfig();
  return (
    <input
      data-slot="sidebar-input"
      className={cn(
        "h-8 w-full min-w-0 rounded-lg bg-background px-2.5 text-sm text-foreground ring-1 ring-border outline-none transition-[box-shadow,opacity] duration-150 placeholder:text-tertiary focus-visible:ring-strong",
        iconOnly && "pointer-events-none opacity-0",
        className,
      )}
      tabIndex={iconOnly ? -1 : undefined}
      {...props}
    />
  );
}

export function SidebarHeader({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="sidebar-header" className={cn("flex flex-col gap-2 p-2", className)} {...props} />;
}

export function SidebarFooter({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="sidebar-footer" className={cn("mt-auto flex flex-col gap-2 p-2", className)} {...props} />;
}

export function SidebarSeparator({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="sidebar-separator" role="none" className={cn("mx-2 h-px shrink-0 bg-border", className)} {...props} />;
}

export function SidebarContent({ className, ...props }: ComponentProps<"div">) {
  const { iconOnly } = useSidebarConfig();
  return (
    <div
      data-slot="sidebar-content"
      className={cn("flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto overscroll-contain py-1 [scrollbar-width:thin]", iconOnly && "[scrollbar-width:none]", className)}
      {...props}
    />
  );
}

// ---------------------------------------------------------------- groups

const GroupContext = createContext<{ open: boolean; setOpen: (o: boolean) => void; labelId: string; contentId: string } | null>(null);

export interface SidebarGroupProps extends ComponentProps<"div"> {
  /** Starting state when the sidebar's sections are collapsible. */
  defaultOpen?: boolean;
}

export function SidebarGroup({ className, defaultOpen = true, ...props }: SidebarGroupProps) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const labelId = `${id}-label`;
  return (
    <GroupContext.Provider value={{ open, setOpen, labelId, contentId: `${id}-content` }}>
      <div data-slot="sidebar-group" role="group" aria-labelledby={labelId} className={cn("relative flex w-full min-w-0 flex-col px-2 py-1", className)} {...props} />
    </GroupContext.Provider>
  );
}

export function SidebarGroupLabel({ className, children, ...props }: ComponentProps<"div">) {
  const { sections, iconOnly } = useSidebarConfig();
  const group = useContext(GroupContext);
  const hidden = sections === "off" || iconOnly;
  const classes = cn(
    "flex h-8 shrink-0 items-center gap-1 overflow-hidden rounded-md px-2 text-xs font-medium whitespace-nowrap text-muted-foreground outline-none transition-[height,opacity] duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
    hidden && "pointer-events-none h-0 opacity-0",
    className,
  );
  if (sections === "collapsible" && group) {
    return (
      <button
        type="button"
        id={group.labelId}
        data-slot="sidebar-group-label"
        data-sound={group.open ? "close" : "open"}
        aria-expanded={group.open}
        aria-controls={group.contentId}
        tabIndex={hidden ? -1 : undefined}
        onClick={() => group.setOpen(!group.open)}
        className={cn(classes, "w-full text-start hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30")}
        {...(props as ComponentProps<"button">)}
      >
        <span className="min-w-0 flex-1 truncate">{children}</span>
        <ChevronDown weight="bold" className={cn("size-3 shrink-0 transition-transform duration-[250ms] motion-reduce:transition-none", !group.open && "-rotate-90 rtl:rotate-90")} />
      </button>
    );
  }
  return (
    <div id={group?.labelId} data-slot="sidebar-group-label" aria-hidden={sections === "off" || undefined} className={classes} {...props}>
      <span className="truncate">{children}</span>
    </div>
  );
}

export function SidebarGroupAction({ className, ...props }: ComponentProps<"button">) {
  const { iconOnly } = useSidebarConfig();
  return (
    <button
      type="button"
      data-slot="sidebar-group-action"
      data-sound="tap"
      className={cn(
        "absolute end-3 top-2.5 flex size-5 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30 [&>svg]:size-3.5",
        iconOnly && "hidden",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarGroupContent({ className, children, ...props }: ComponentProps<"div">) {
  const { sections, iconOnly } = useSidebarConfig();
  const { animations } = useSidebar();
  const group = useContext(GroupContext);
  const folds = sections === "collapsible" && !iconOnly && group;
  const open = folds ? group.open : true;
  const body = (
    <div data-slot="sidebar-group-content" id={group?.contentId} className={cn("w-full text-sm", className)} {...props}>
      {children}
    </div>
  );
  if (!folds) return body;
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="content"
          className="overflow-hidden"
          initial={animations.folding ? { height: 0, opacity: 0 } : { opacity: 1 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={animations.folding ? { height: 0, opacity: 0 } : { opacity: 0, transition: { duration: 0 } }}
          transition={{ duration: animations.folding ? DUR.base : 0, ease: EASE }}
        >
          {body}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ---------------------------------------------------------------- menus

export function SidebarMenu({ className, ...props }: ComponentProps<"ul">) {
  return <ul data-slot="sidebar-menu" className={cn("flex w-full min-w-0 flex-col gap-0.5", className)} {...props} />;
}

export function SidebarMenuItem({ className, ...props }: ComponentProps<"li">) {
  return <li data-slot="sidebar-menu-item" className={cn("group/menu-item relative", className)} {...props} />;
}

export interface SidebarMenuButtonProps extends ComponentProps<"button"> {
  isActive?: boolean;
  /** An icon component (from @/components/icons); it fills when active if the sidebar asks. */
  icon?: ElementType;
  /** Shown beside the icon column when collapsed; defaults to a string label. */
  tooltip?: string;
  size?: "default" | "sm" | "lg";
  render?: RenderProp;
}

export function SidebarMenuButton({ className, isActive = false, icon: Icon, tooltip, size = "default", render, children, onPointerEnter, onPointerLeave, onFocus, onBlur, ...props }: SidebarMenuButtonProps) {
  const { iconOnly, filledIcons, activeLine, highlightId, lineId } = useSidebarConfig();
  const { animations, showTip, hideTip } = useSidebar();
  const tipLabel = tooltip ?? (typeof children === "string" ? children : undefined);
  const content = (
    <>
      {isActive && (
        <motion.span
          aria-hidden
          layoutId={animations.highlight ? highlightId : undefined}
          transition={morphSpring}
          className="absolute inset-0 -z-10 rounded-lg bg-accent"
        />
      )}
      {isActive && activeLine && (
        <motion.span
          aria-hidden
          layoutId={animations.activeLine ? lineId : undefined}
          transition={morphSpring}
          className="absolute -start-2 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-foreground"
        />
      )}
      {Icon && <Icon weight={isActive && filledIcons ? "fill" : "regular"} className="size-4 shrink-0" />}
      <span className={cn("min-w-0 flex-1 truncate text-start transition-opacity duration-150", iconOnly && "opacity-0")}>{children}</span>
    </>
  );
  return renderElement(render, "button", {
    type: render ? undefined : "button",
    "data-slot": "sidebar-menu-button",
    "data-active": isActive || undefined,
    "data-size": size,
    "data-sound": "select",
    "aria-current": isActive ? "page" : undefined,
    onPointerEnter: (e: ReactPointerEvent<HTMLButtonElement>) => {
      onPointerEnter?.(e);
      if (iconOnly && tipLabel && e.pointerType === "mouse") showTip(tipLabel, e.currentTarget);
    },
    onPointerLeave: (e: ReactPointerEvent<HTMLButtonElement>) => {
      onPointerLeave?.(e);
      hideTip();
    },
    onFocus: (e: FocusEvent<HTMLButtonElement>) => {
      onFocus?.(e);
      if (iconOnly && tipLabel && e.currentTarget.matches(":focus-visible")) showTip(tipLabel, e.currentTarget);
    },
    onBlur: (e: FocusEvent<HTMLButtonElement>) => {
      onBlur?.(e);
      hideTip();
    },
    className: cn(
      "relative isolate flex w-full min-w-0 items-center gap-2 rounded-lg px-2 text-start whitespace-nowrap text-foreground-2 outline-none",
      "transition-[color,background-color,transform] duration-150 hover:bg-accent/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45",
      "data-[active]:font-medium data-[active]:text-foreground data-[active]:hover:bg-transparent",
      animations.press && "active:scale-[0.98]",
      size === "sm" ? "h-7 text-[13px]" : size === "lg" ? "h-12" : "h-8",
      // Room for a badge or action at the end.
      !iconOnly && "group-has-data-[slot=sidebar-menu-badge]/menu-item:pe-9 group-has-data-[slot=sidebar-menu-action]/menu-item:pe-9",
      className,
    ),
    ...props,
    children: content,
  });
}

export function SidebarMenuAction({ className, showOnHover = false, ...props }: ComponentProps<"button"> & { showOnHover?: boolean }) {
  const { iconOnly } = useSidebarConfig();
  return (
    <button
      type="button"
      data-slot="sidebar-menu-action"
      data-sound="tap"
      className={cn(
        "absolute end-1 top-1 flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none transition-[color,background-color,opacity] duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30 [&>svg]:size-3.5",
        showOnHover && "pointer-fine:opacity-0 pointer-fine:group-hover/menu-item:opacity-100 pointer-fine:group-focus-within/menu-item:opacity-100",
        iconOnly && "hidden",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarMenuBadge({ className, ...props }: ComponentProps<"span">) {
  const { iconOnly } = useSidebarConfig();
  return (
    <span
      data-slot="sidebar-menu-badge"
      className={cn(
        "pointer-events-none absolute end-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-medium text-muted-foreground tabular-nums transition-opacity duration-150 select-none",
        iconOnly && "opacity-0",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarMenuSkeleton({ className, showIcon = true, ...props }: ComponentProps<"div"> & { showIcon?: boolean }) {
  const [w] = useState(() => `${50 + Math.round(Math.random() * 35)}%`);
  return (
    <div data-slot="sidebar-menu-skeleton" aria-hidden className={cn("flex h-8 items-center gap-2 rounded-lg px-2", className)} {...props}>
      {showIcon && <span className="size-4 shrink-0 rounded-md k-shimmer" />}
      <span className="h-3 rounded-full k-shimmer" style={{ width: w } as CSSProperties} />
    </div>
  );
}

export function SidebarMenuSub({ className, ...props }: ComponentProps<"ul">) {
  const { iconOnly } = useSidebarConfig();
  return <ul data-slot="sidebar-menu-sub" className={cn("ms-4 mt-0.5 flex min-w-0 flex-col gap-0.5 border-s border-border ps-2", iconOnly && "hidden", className)} {...props} />;
}

export function SidebarMenuSubItem({ className, ...props }: ComponentProps<"li">) {
  return <li data-slot="sidebar-menu-sub-item" className={cn("relative", className)} {...props} />;
}

export function SidebarMenuSubButton({ className, isActive = false, render, ...props }: ComponentProps<"a"> & { isActive?: boolean; render?: RenderProp }) {
  return renderElement(render, "a", {
    "data-slot": "sidebar-menu-sub-button",
    "data-active": isActive || undefined,
    "data-sound": "select",
    "aria-current": isActive ? "page" : undefined,
    className: cn(
      "flex h-7 min-w-0 items-center gap-2 rounded-md px-2 text-[13px] text-muted-foreground outline-none transition-colors duration-150 hover:bg-accent/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30 data-[active]:bg-accent data-[active]:text-foreground [&>span]:truncate",
      className,
    ),
    ...props,
  });
}
