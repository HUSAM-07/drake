// Command Menu (Kobra): a fast, nested command palette. Opened by its trigger or by ⌘K / Ctrl+K
// (`hotkey`: always, only while the trigger is on screen, or off). Actions come as data: groups,
// icons, shortcuts, hints, a badge ("Current"), hidden ones that only surface when searched, and
// `children` that open a nested page. Pages stack as breadcrumb chips (Home › Theme); Backspace
// in an empty field or Esc goes back a page, Esc on the first page closes. Built on cmdk (list,
// filtering, arrow keys, type-to-search) inside a Radix Dialog (focus trap, overlay); the panel
// eases its height between pages.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Command } from "cmdk";
import { Dialog as DialogPrimitive } from "radix-ui";
import { AnimatePresence, motion, useInView } from "motion/react";
import { ChevronRight, Search } from "@/components/icons-kobra";
import { cn, DUR, EASE, useControllableState, useReducedMotion } from "./_shared";
import { Button } from "./button";
import { Badge } from "./badge";
import { Kbd, Shortcut } from "./kbd";

export interface CommandMenuAction {
  id: string;
  label: string;
  group?: string;
  icon?: ReactNode;
  /** "mod+T", "shift+mod+P"… */
  shortcut?: string;
  /** Quiet text on the right ("Jump to"). */
  hint?: string;
  /** A badge on the row ("Current", "New"). */
  badge?: string;
  /** Extra words it should match. */
  keywords?: string[];
  disabled?: boolean;
  /** Only listed when the search matches it. */
  hidden?: boolean;
  /** The breadcrumb label for its page (defaults to the label). */
  crumb?: string;
  /** Selecting it opens these as a page. */
  children?: CommandMenuAction[];
  /** Placeholder for its page. */
  placeholder?: string;
  onSelect?: () => void;
  /** Keep the menu open after running it. */
  keepOpen?: boolean;
}

/** Rank a row: exact, prefix, word start, contains, keyword, then letters in order. */
function score(_value: string, search: string, keywords?: string[]) {
  const q = search.trim().toLowerCase();
  if (!q) return 1;
  const [label = "", ...extra] = (keywords ?? []).map((k) => k.toLowerCase());
  if (label === q) return 1;
  if (label.startsWith(q)) return 0.9;
  if (label.split(/\s+/).some((w) => w.startsWith(q))) return 0.8;
  if (label.includes(q)) return 0.7;
  if (extra.some((k) => k.includes(q))) return 0.6;
  let at = -1;
  for (const ch of q) {
    at = label.indexOf(ch, at + 1);
    if (at === -1) return 0;
  }
  return 0.2;
}

export interface CommandMenuProps {
  actions: CommandMenuAction[];
  placeholder?: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** ⌘K / Ctrl+K: everywhere, only while the trigger is on screen, or never. */
  hotkey?: "always" | "visible" | false;
  /** The trigger's label; null renders no trigger (open it with `open` or the hotkey). */
  trigger?: ReactNode | null;
  className?: string;
}

export function CommandMenu({ actions, placeholder = "Type a command or search…", open: openProp, defaultOpen = false, onOpenChange, hotkey = "always", trigger = "Open command menu", className }: CommandMenuProps) {
  const [open, setOpen] = useControllableState({ value: openProp, defaultValue: defaultOpen, onChange: onOpenChange });
  const [stack, setStack] = useState<CommandMenuAction[]>([]);
  const [search, setSearch] = useState("");
  const reduced = useReducedMotion();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const onScreen = useInView(triggerRef);

  const page = stack.at(-1);
  const options = page?.children ?? actions;

  const reset = useCallback(() => {
    setStack([]);
    setSearch("");
  }, []);

  useEffect(() => {
    if (!hotkey || (hotkey === "visible" && !onScreen)) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hotkey, onScreen, setOpen]);

  // Start from Home each time it opens.
  useEffect(() => {
    if (!open) {
      const t = window.setTimeout(reset, 200);
      return () => window.clearTimeout(t);
    }
  }, [open, reset]);

  const back = useCallback(() => {
    setStack((s) => s.slice(0, -1));
    setSearch("");
  }, []);

  const run = (a: CommandMenuAction) => {
    if (a.disabled) return;
    if (a.children) {
      setStack((s) => [...s, a]);
      setSearch("");
      return;
    }
    a.onSelect?.();
    if (!a.keepOpen) setOpen(false);
  };

  const query = search.trim();
  const visible = query ? options : options.filter((a) => !a.hidden);
  const groups = useMemo(() => {
    const out: { name: string | undefined; items: CommandMenuAction[] }[] = [];
    for (const a of visible) {
      const g = out.find((x) => x.name === a.group);
      if (g) g.items.push(a);
      else out.push({ name: a.group, items: [a] });
    }
    return out;
  }, [visible]);

  return (
    <>
      {trigger !== null && (
        <Button ref={triggerRef} variant="outline" data-sound="open" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} className={className}>
          {trigger}
          {hotkey !== false && <Shortcut keys="mod+K" size="sm" className="ms-1" />}
        </Button>
      )}
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <AnimatePresence>
          {open && (
            <DialogPrimitive.Portal forceMount>
              <DialogPrimitive.Overlay asChild forceMount>
                <motion.div className="fixed inset-0 z-50 bg-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DUR.base, ease: EASE }} />
              </DialogPrimitive.Overlay>
              <DialogPrimitive.Content
                asChild
                forceMount
                aria-describedby={undefined}
                onEscapeKeyDown={(e) => {
                  if (stack.length) {
                    e.preventDefault();
                    back();
                  }
                }}
              >
                <motion.div
                  data-slot="command-menu"
                  className="fixed top-4 left-1/2 z-50 w-[min(36rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-flyout outline-none sm:top-[14vh]"
                  initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: -4 }}
                  transition={{ duration: DUR.fast, ease: EASE }}
                  style={{ x: "-50%" }}
                >
                  <DialogPrimitive.Title className="sr-only">Command menu</DialogPrimitive.Title>
                  <Command
                    label="Command menu"
                    loop
                    filter={score}
                    onKeyDown={(e) => {
                      if (e.key === "Backspace" && !search && stack.length) {
                        e.preventDefault();
                        back();
                      }
                    }}
                  >
                    <nav aria-label="Pages" className="flex items-center gap-1 overflow-x-auto px-3 pt-3 text-xs">
                      <Crumb label="Home" current={!stack.length} onClick={reset} />
                      <AnimatePresence initial={false}>
                        {stack.map((a, i) => (
                          <motion.span key={a.id} className="flex shrink-0 items-center gap-1" initial={{ opacity: 0, x: reduced ? 0 : -6, filter: reduced ? "none" : "blur(3px)" }} animate={{ opacity: 1, x: 0, filter: "blur(0px)" }} exit={{ opacity: 0, x: reduced ? 0 : -6 }} transition={{ duration: DUR.fast, ease: EASE }}>
                            <ChevronRight weight="bold" className="size-3 text-tertiary" />
                            <Crumb
                              label={a.crumb ?? a.label}
                              current={i === stack.length - 1}
                              onClick={() => {
                                setStack((s) => s.slice(0, i + 1));
                                setSearch("");
                              }}
                            />
                          </motion.span>
                        ))}
                      </AnimatePresence>
                    </nav>
                    <div className="flex items-center gap-2.5 border-b border-border px-4">
                      <Command.Input
                        autoFocus
                        value={search}
                        onValueChange={setSearch}
                        placeholder={page?.placeholder ?? placeholder}
                        className="h-13 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-tertiary"
                      />
                      <DialogPrimitive.Close asChild>
                        <button type="button" data-sound="close" aria-label="Close" className="shrink-0 rounded-[5px] outline-none focus-visible:ring-2 focus-visible:ring-ring/30">
                          <Kbd size="md">Esc</Kbd>
                        </button>
                      </DialogPrimitive.Close>
                    </div>
                    <Command.List className="box-content max-h-[min(22rem,60vh)] overflow-y-auto overscroll-contain px-2 py-2 motion-safe:transition-[height] motion-safe:duration-250" style={{ height: "var(--cmdk-list-height)", transitionTimingFunction: "var(--ease-out)" }}>
                      <Command.Empty className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted-foreground">
                        <Search className="size-5 text-tertiary" />
                        <span>
                          No results for <span className="font-medium text-foreground">“{query}”</span>.
                        </span>
                      </Command.Empty>
                      {groups.map((g) => (
                        <Command.Group
                          key={`${page?.id ?? "root"}-${g.name ?? "_"}`}
                          heading={g.name}
                          className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-tertiary"
                        >
                          {g.items.map((a) => (
                            <Command.Item
                              key={a.id}
                              value={a.id}
                              keywords={[a.label, ...(a.keywords ?? [])]}
                              disabled={a.disabled}
                              onSelect={() => run(a)}
                              data-sound={a.children ? "chirp" : "command"}
                              className="group/item flex h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm outline-none select-none data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-45 data-[selected=true]:bg-accent"
                            >
                              {a.icon && <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground group-data-[selected=true]/item:text-foreground [&_svg]:size-[18px]">{a.icon}</span>}
                              <span className="min-w-0 flex-1 truncate" title={a.label}>
                                {a.label}
                              </span>
                              {a.badge && (
                                <Badge size="sm" tone="neutral">
                                  {a.badge}
                                </Badge>
                              )}
                              {a.children ? (
                                <ChevronRight weight="bold" className="size-3.5 shrink-0 text-tertiary" />
                              ) : a.shortcut ? (
                                <Shortcut keys={a.shortcut} size="sm" className="shrink-0" />
                              ) : a.hint ? (
                                <span className="shrink-0 text-xs text-tertiary">{a.hint}</span>
                              ) : null}
                            </Command.Item>
                          ))}
                        </Command.Group>
                      ))}
                    </Command.List>
                  </Command>
                </motion.div>
              </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
          )}
        </AnimatePresence>
      </DialogPrimitive.Root>
    </>
  );
}

function Crumb({ label, current, onClick }: { label: string; current: boolean; onClick: () => void }) {
  return current ? (
    <span aria-current="page" className="rounded-md bg-muted px-2 py-1 font-medium text-foreground">
      {label}
    </span>
  ) : (
    <button type="button" data-sound="select" onClick={onClick} className="rounded-md bg-muted/50 px-2 py-1 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30">
      {label}
    </button>
  );
}
