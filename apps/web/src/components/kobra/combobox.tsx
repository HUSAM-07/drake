// Combobox (Kobra): a searchable option picker. A text field with a chevron (and a clear button
// once something is chosen or typed) over a listbox that filters as you type, highlighting the
// matched text, with groups, disabled options and a "No results" state. Keyboard follows the ARIA
// combobox pattern: focus stays in the input, ArrowUp/ArrowDown move through the options
// (aria-activedescendant), Home/End jump, Enter picks, Escape closes (and clears on a second press),
// Alt+ArrowDown opens. Radix Popover only positions the list; motion animates it in and out.
// Fifteen parts: Combobox, ComboboxControl, ComboboxInput, ComboboxTrigger, ComboboxClear,
// ComboboxContent, ComboboxList, ComboboxGroup, ComboboxGroupLabel, ComboboxItem,
// ComboboxItemIndicator, ComboboxHighlight, ComboboxEmpty, ComboboxSeparator, ComboboxStatus.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type RefObject,
} from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, X } from "@/components/icons-kobra";
import { cn, DUR, EASE, useControllableState, useReducedMotion } from "./_shared";

type ItemInfo = { label: string; disabled: boolean };

interface ComboboxCtx {
  id: string;
  value: string | null;
  select: (value: string, label: string) => void;
  clear: () => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  text: string;
  setText: (text: string) => void;
  query: string;
  matches: (label: string) => boolean;
  matchCount: number;
  register: (value: string, info: ItemInfo) => () => void;
  active: string | null;
  setActive: (value: string | null) => void;
  move: (dir: 1 | -1 | "first" | "last") => void;
  listRef: RefObject<HTMLDivElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  controlRef: RefObject<HTMLDivElement | null>;
  disabled: boolean;
  invalid: boolean;
  optionId: (value: string) => string;
}

const Ctx = createContext<ComboboxCtx | null>(null);
function useCombobox() {
  const c = useContext(Ctx);
  if (!c) throw new Error("Combobox parts must sit inside <Combobox>.");
  return c;
}

const defaultFilter = (label: string, query: string) => label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());

export interface ComboboxProps extends Omit<HTMLAttributes<HTMLDivElement>, "defaultValue" | "onChange"> {
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (value: string | null) => void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  invalid?: boolean;
  /** Decide whether an option's label matches the typed text. */
  filter?: (label: string, query: string) => boolean;
}

export function Combobox({
  value,
  defaultValue = null,
  onValueChange,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  disabled = false,
  invalid = false,
  filter = defaultFilter,
  className,
  children,
  ...props
}: ComboboxProps) {
  const [current, setCurrent] = useControllableState<string | null>({ value, defaultValue, onChange: onValueChange });
  const [open, setOpenState] = useControllableState({ value: openProp, defaultValue: defaultOpen, onChange: onOpenChange });
  const id = useId();
  const items = useRef(new Map<string, ItemInfo>());
  const [version, setVersion] = useState(0);
  const [text, setTextState] = useState("");
  const [dirty, setDirty] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const controlRef = useRef<HTMLDivElement>(null);
  // The chosen option's label, remembered so the field can show it while the list is closed.
  const chosenLabel = useRef<string>("");
  const currentRef = useRef(current);
  currentRef.current = current;

  const query = dirty ? text : "";
  const matches = useCallback((label: string) => !query.trim() || filter(label, query), [filter, query]);
  const matchCount = useMemo(() => {
    void version;
    let n = 0;
    items.current.forEach((info) => matches(info.label) && n++);
    return n;
  }, [matches, version]);

  // Items register while mounted (a hidden copy keeps them mounted while the list is closed);
  // a count covers the moment both copies exist during the closing animation. Labels are cached
  // so the field can always show the chosen option's label.
  const counts = useRef(new Map<string, number>());
  const labels = useRef(new Map<string, string>());
  const register = useCallback((v: string, info: ItemInfo) => {
    items.current.set(v, info);
    labels.current.set(v, info.label);
    counts.current.set(v, (counts.current.get(v) ?? 0) + 1);
    if (v === currentRef.current) chosenLabel.current = info.label;
    setVersion((n) => n + 1);
    return () => {
      const n = (counts.current.get(v) ?? 1) - 1;
      counts.current.set(v, n);
      if (n <= 0) items.current.delete(v);
      setVersion((n) => n + 1);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the field's text in step with the value when it changes from outside.
  useEffect(() => {
    if (current === null) {
      chosenLabel.current = "";
      if (!open) setTextState("");
      return;
    }
    const label = labels.current.get(current);
    if (label) chosenLabel.current = label;
    if (!open) setTextState(chosenLabel.current || current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  const setOpen = useCallback(
    (next: boolean) => {
      if (disabled && next) return;
      setOpenState(next);
      if (!next) {
        setDirty(false);
        setActive(null);
        setTextState(chosenLabel.current || (current ?? ""));
      }
    },
    [current, disabled, setOpenState],
  );

  const enabledOptions = () => Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-slot="combobox-item"]:not([data-disabled])') ?? []);

  const move = useCallback((dir: 1 | -1 | "first" | "last") => {
    const opts = enabledOptions();
    if (!opts.length) return setActive(null);
    setActive((prev) => {
      const i = opts.findIndex((o) => o.dataset.value === prev);
      let n: number;
      if (dir === "first") n = 0;
      else if (dir === "last") n = opts.length - 1;
      else if (i < 0) n = dir === 1 ? 0 : opts.length - 1;
      else n = (i + dir + opts.length) % opts.length;
      opts[n]!.scrollIntoView({ block: "nearest" });
      return opts[n]!.dataset.value ?? null;
    });
  }, []);

  // When the list opens or the query changes, point at the chosen option or the first match.
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      const opts = enabledOptions();
      const chosen = opts.find((o) => o.dataset.value === current && !dirty);
      const target = chosen ?? opts[0];
      setActive(target?.dataset.value ?? null);
      target?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query, matchCount]);

  const ctx: ComboboxCtx = {
    id,
    value: current,
    select: (v, label) => {
      chosenLabel.current = label;
      setCurrent(v);
      setTextState(label);
      setDirty(false);
      setOpenState(false);
      setActive(null);
    },
    clear: () => {
      chosenLabel.current = "";
      setCurrent(null);
      setTextState("");
      setDirty(false);
      inputRef.current?.focus();
    },
    open,
    setOpen,
    text,
    setText: (t) => {
      setTextState(t);
      setDirty(true);
      if (!open) setOpenState(true);
    },
    query,
    matches,
    matchCount,
    register,
    active,
    setActive,
    move,
    listRef,
    inputRef,
    controlRef,
    disabled,
    invalid,
    optionId: (v) => `${id}-opt-${encodeURIComponent(v).replace(/%/g, "_")}`,
  };

  return (
    <Ctx.Provider value={ctx}>
      <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
        <div data-slot="combobox" data-disabled={disabled || undefined} className={cn("relative w-full min-w-0", className)} {...props}>
          {children}
        </div>
      </PopoverPrimitive.Root>
    </Ctx.Provider>
  );
}

/** The field: the input plus its trailing buttons, and the anchor the list opens from. */
export function ComboboxControl({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  const c = useCombobox();
  return (
    <PopoverPrimitive.Anchor asChild>
      <div
        ref={c.controlRef}
        role="group"
        data-slot="combobox-control"
        data-invalid={c.invalid || undefined}
        className={cn(
          "flex h-9 w-full min-w-0 items-center rounded-lg bg-background k-raise transition-[box-shadow,background-color] duration-150",
          "focus-within:ring-3 focus-within:ring-ring/25",
          "data-invalid:shadow-none data-invalid:ring-1 data-invalid:ring-destructive data-invalid:focus-within:ring-3 data-invalid:focus-within:ring-destructive/25",
          c.disabled && "cursor-not-allowed opacity-45",
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </PopoverPrimitive.Anchor>
  );
}

export function ComboboxInput({ className, onKeyDown, onBlur, onFocus, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const c = useCombobox();
  const listId = `${c.id}-list`;
  return (
    <input
      ref={c.inputRef}
      data-slot="combobox-input"
      role="combobox"
      aria-expanded={c.open}
      aria-controls={c.open ? listId : undefined}
      aria-autocomplete="list"
      aria-activedescendant={c.open && c.active !== null ? c.optionId(c.active) : undefined}
      aria-invalid={c.invalid || undefined}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="none"
      spellCheck={false}
      disabled={c.disabled}
      value={c.text}
      onChange={(e) => c.setText(e.target.value)}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented) return;
        switch (e.key) {
          case "ArrowDown":
            e.preventDefault();
            if (!c.open) c.setOpen(true);
            else c.move(1);
            break;
          case "ArrowUp":
            e.preventDefault();
            if (!c.open) c.setOpen(true);
            else c.move(-1);
            break;
          case "Home":
          case "End":
            if (c.open && c.active !== null) {
              e.preventDefault();
              c.move(e.key === "Home" ? "first" : "last");
            }
            break;
          case "Enter": {
            if (!c.open || c.active === null) return;
            e.preventDefault();
            const el = document.getElementById(c.optionId(c.active));
            el?.click();
            break;
          }
          case "Escape":
            if (c.open) {
              e.preventDefault();
              c.setOpen(false);
            } else if (c.text || c.value !== null) {
              e.preventDefault();
              c.clear();
            }
            break;
          case "Tab":
            if (c.open) c.setOpen(false);
            break;
        }
      }}
      onFocus={onFocus}
      onBlur={(e) => {
        onBlur?.(e);
        // Leaving for something outside the field and the list closes it.
        const to = e.relatedTarget as Node | null;
        if (to && (c.controlRef.current?.contains(to) || c.listRef.current?.contains(to))) return;
        if (c.open) c.setOpen(false);
      }}
      className={cn(
        "h-full w-full min-w-0 flex-1 bg-transparent ps-3 pe-1 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed",
        className,
      )}
      {...props}
    />
  );
}

const iconButton =
  "grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/25 disabled:pointer-events-none";

export function ComboboxTrigger({ className, ...props }: HTMLAttributes<HTMLButtonElement>) {
  const c = useCombobox();
  return (
    <button
      type="button"
      tabIndex={-1}
      data-slot="combobox-trigger"
      data-sound={c.open ? "close" : "open"}
      aria-label={c.open ? "Close options" : "Show options"}
      disabled={c.disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        c.setOpen(!c.open);
        c.inputRef.current?.focus();
      }}
      className={cn(iconButton, "me-1", className)}
      {...props}
    >
      <ChevronDown className={cn("size-4 transition-transform duration-150", c.open && "rotate-180")} />
    </button>
  );
}

export function ComboboxClear({ className, ...props }: HTMLAttributes<HTMLButtonElement>) {
  const c = useCombobox();
  const reduced = useReducedMotion();
  const shown = !c.disabled && (c.text !== "" || c.value !== null);
  return (
    <AnimatePresence initial={false}>
      {shown && (
        <motion.button
          type="button"
          data-slot="combobox-clear"
          data-sound="tap"
          aria-label="Clear"
          onMouseDown={(e) => e.preventDefault()}
          onClick={c.clear}
          initial={{ opacity: 0, scale: reduced ? 1 : 0.7 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: reduced ? 1 : 0.7 }}
          transition={{ duration: DUR.fast, ease: EASE }}
          className={cn(iconButton, className)}
          {...(props as object)}
        >
          <X className="size-3.5" />
        </motion.button>
      )}
    </AnimatePresence>
  );
}

/** The floating list. Stays mounted while closed only long enough to animate out. */
export function ComboboxContent({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  const c = useCombobox();
  const reduced = useReducedMotion();
  return (
    <>
      {!c.open && (
        <div hidden data-slot="combobox-registry">
          <HiddenCtx.Provider value>{children}</HiddenCtx.Provider>
        </div>
      )}
    <PopoverPrimitive.Portal forceMount>
      <AnimatePresence>
        {c.open && (
          <PopoverPrimitive.Content
            forceMount
            asChild
            align="start"
            sideOffset={6}
            collisionPadding={12}
            onOpenAutoFocus={(e) => e.preventDefault()}
            onCloseAutoFocus={(e) => e.preventDefault()}
            onInteractOutside={(e) => {
              if (c.controlRef.current?.contains(e.target as Node)) e.preventDefault();
            }}
          >
            <motion.div
              data-slot="combobox-content"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
              transition={{ duration: DUR.fast, ease: EASE }}
              className={cn(
                "z-50 w-(--radix-popover-trigger-width) max-w-[calc(100vw-1.5rem)] origin-(--radix-popover-content-transform-origin) overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-flyout outline-none",
                className,
              )}
              {...(props as object)}
            >
              {children}
            </motion.div>
          </PopoverPrimitive.Content>
        )}
      </AnimatePresence>
    </PopoverPrimitive.Portal>
    </>
  );
}

/** True inside the closed list's invisible copy, which only keeps the options registered. */
const HiddenCtx = createContext(false);

export function ComboboxList({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const c = useCombobox();
  if (useContext(HiddenCtx)) return <>{props.children}</>;
  return (
    <div
      ref={c.listRef}
      id={`${c.id}-list`}
      role="listbox"
      data-slot="combobox-list"
      className={cn("max-h-72 overflow-y-auto overscroll-contain p-1", c.matchCount === 0 && "hidden", className)}
      {...props}
    />
  );
}

/** A labelled run of options; hides itself when none of its options match. */
export function ComboboxGroup({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  const labelId = useId();
  if (useContext(HiddenCtx)) return <>{children}</>;
  return (
    <GroupCtx.Provider value={labelId}>
      <div role="group" aria-labelledby={labelId} data-slot="combobox-group" className={cn("not-has-data-[slot=combobox-item]:hidden", className)} {...props}>
        {children}
      </div>
    </GroupCtx.Provider>
  );
}
const GroupCtx = createContext<string | undefined>(undefined);

export function ComboboxGroupLabel({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const id = useContext(GroupCtx);
  if (useContext(HiddenCtx)) return null;
  return <div id={id} data-slot="combobox-group-label" className={cn("px-2 pt-2 pb-1 text-xs text-muted-foreground", className)} {...props} />;
}

export interface ComboboxItemProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  value: string;
  /** The text matched against and shown in the field once picked (defaults to value). */
  label?: string;
  disabled?: boolean;
  /** Custom content; by default the label with the matched text highlighted, and a check. */
  children?: ReactNode;
}

export function ComboboxItem({ value, label = value, disabled = false, className, children, ...props }: ComboboxItemProps) {
  const c = useCombobox();
  const { register } = c;
  useLayoutEffect(() => register(value, { label, disabled }), [register, value, label, disabled]);
  const hidden = useContext(HiddenCtx);
  if (hidden) return null;
  if (!c.matches(label)) return null;
  const selected = c.value === value;
  const active = c.active === value;
  return (
    <div
      id={c.optionId(value)}
      role="option"
      aria-selected={selected}
      aria-disabled={disabled || undefined}
      data-slot="combobox-item"
      data-value={value}
      data-active={active || undefined}
      data-disabled={disabled || undefined}
      data-sound="select"
      onMouseDown={(e) => e.preventDefault()}
      onPointerMove={() => !disabled && !active && c.setActive(value)}
      onClick={() => !disabled && c.select(value, label)}
      className={cn(
        "relative flex cursor-default items-center gap-2 rounded-md py-1.5 ps-2 pe-8 text-sm text-foreground-2 select-none",
        "data-active:bg-accent data-active:text-foreground aria-selected:text-foreground",
        "data-disabled:cursor-not-allowed data-disabled:opacity-45",
        className,
      )}
      {...props}
    >
      {children ?? (
        <>
          <span className="min-w-0 flex-1 truncate" title={label}>
            <ComboboxHighlight text={label} />
          </span>
          <ComboboxItemIndicator selected={selected} />
        </>
      )}
    </div>
  );
}

export function ComboboxItemIndicator({ selected, className }: { selected: boolean; className?: string }) {
  return (
    <span data-slot="combobox-item-indicator" aria-hidden className={cn("absolute end-2 grid size-4 place-items-center", className)}>
      {selected && <Check className="size-4" />}
    </span>
  );
}

/** Renders text with the current query's first match emphasised. */
export function ComboboxHighlight({ text, className }: { text: string; className?: string }) {
  const { query } = useCombobox();
  const q = query.trim();
  const at = q ? text.toLocaleLowerCase().indexOf(q.toLocaleLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark data-slot="combobox-highlight" className={cn("bg-transparent font-semibold text-foreground underline decoration-foreground/30 underline-offset-2", className)}>
        {text.slice(at, at + q.length)}
      </mark>
      {text.slice(at + q.length)}
    </>
  );
}

/** Shown in place of the list when nothing matches. */
export function ComboboxEmpty({ className, children = "No results", ...props }: HTMLAttributes<HTMLDivElement>) {
  const c = useCombobox();
  const hidden = useContext(HiddenCtx);
  if (hidden || c.matchCount > 0) return null;
  return (
    <div data-slot="combobox-empty" className={cn("px-3 py-6 text-center text-sm text-muted-foreground", className)} {...props}>
      {children}
      {c.query.trim() && <span className="mt-1 block truncate text-xs text-tertiary">for "{c.query.trim()}"</span>}
    </div>
  );
}

export function ComboboxSeparator({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div role="separator" data-slot="combobox-separator" className={cn("-mx-1 my-1 h-px bg-border-faint", className)} {...props} />;
}

/** A polite live region announcing how many options match (screen readers only by default). */
export function ComboboxStatus({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const c = useCombobox();
  const msg = !c.open ? "" : c.matchCount === 0 ? "No results" : `${c.matchCount} option${c.matchCount === 1 ? "" : "s"}`;
  return (
    <div aria-live="polite" data-slot="combobox-status" className={cn("sr-only", className)} {...props}>
      {msg}
    </div>
  );
}
