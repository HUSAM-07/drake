// Multi Select (Kobra): several values picked from one list, shown as chips inside the field.
// Typing filters a list of checkbox rows (grouped, with disabled options); ArrowUp/ArrowDown move,
// Enter toggles the highlighted row and keeps the list open, Backspace in an empty field removes
// the last chip, each chip's × removes it, Escape closes. `maxCount` caps how many can be picked
// (the rest go disabled with a note) and `maxVisible` folds extra chips into a "+N" chip. Like
// Kobra's, it takes a fixed set of props rather than parts. Radix Popover positions the list.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, X } from "@/components/icons-kobra";
import { cn, DUR, EASE, liquidSpring, useControllableState, useReducedMotion } from "./_shared";

export interface MultiSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}
export interface MultiSelectGroup {
  label: string;
  options: MultiSelectOption[];
}

export interface MultiSelectProps {
  options: (MultiSelectOption | MultiSelectGroup)[];
  value?: string[];
  defaultValue?: string[];
  onValueChange?: (value: string[]) => void;
  placeholder?: string;
  /** The most values that can be picked. */
  maxCount?: number;
  /** Chips shown before the rest fold into "+N". */
  maxVisible?: number;
  disabled?: boolean;
  invalid?: boolean;
  emptyText?: string;
  "aria-label"?: string;
  id?: string;
  className?: string;
}

const isGroup = (o: MultiSelectOption | MultiSelectGroup): o is MultiSelectGroup => "options" in o;

export function MultiSelect({
  options,
  value,
  defaultValue = [],
  onValueChange,
  placeholder = "Pick frameworks",
  maxCount,
  maxVisible = 3,
  disabled = false,
  invalid = false,
  emptyText = "No results",
  "aria-label": ariaLabel,
  id,
  className,
}: MultiSelectProps) {
  const [selected, setSelected] = useControllableState<string[]>({ value, defaultValue, onChange: onValueChange });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const reduced = useReducedMotion();
  const auto = useId();
  const baseId = id ?? auto;
  const inputRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const groups = useMemo(() => {
    const out: MultiSelectGroup[] = [];
    const loose: MultiSelectOption[] = [];
    for (const o of options) (isGroup(o) ? out.push(o) : loose.push(o));
    return loose.length ? [{ label: "", options: loose }, ...out] : out;
  }, [options]);
  const all = useMemo(() => groups.flatMap((g) => g.options), [groups]);
  const labelOf = (v: string) => all.find((o) => o.value === v)?.label ?? v;

  const q = query.trim().toLocaleLowerCase();
  const filtered = groups
    .map((g) => ({ ...g, options: g.options.filter((o) => !q || o.label.toLocaleLowerCase().includes(q)) }))
    .filter((g) => g.options.length);
  const full = maxCount !== undefined && selected.length >= maxCount;
  const isDisabled = (o: MultiSelectOption) => !!o.disabled || (full && !selected.includes(o.value));
  const navigable = filtered.flatMap((g) => g.options).filter((o) => !isDisabled(o));
  const optionId = (v: string) => `${baseId}-opt-${encodeURIComponent(v).replace(/%/g, "_")}`;

  // Keep the highlight on something that's still in the list.
  useEffect(() => {
    if (!open) return setActive(null);
    if (!active || !navigable.some((o) => o.value === active)) setActive(navigable[0]?.value ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query, selected.length]);

  useEffect(() => {
    if (active) document.getElementById(optionId(active))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const toggle = (v: string) => setSelected((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));
  const remove = (v: string) => {
    setSelected((prev) => prev.filter((x) => x !== v));
    inputRef.current?.focus();
  };
  const move = (dir: 1 | -1) => {
    if (!navigable.length) return;
    const i = navigable.findIndex((o) => o.value === active);
    const n = i < 0 ? (dir === 1 ? 0 : navigable.length - 1) : (i + dir + navigable.length) % navigable.length;
    setActive(navigable[n]!.value);
  };

  const shown = selected.slice(0, maxVisible);
  const hidden = selected.slice(maxVisible);

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={(o) => (disabled ? setOpen(false) : setOpen(o))}>
      <PopoverPrimitive.Anchor asChild>
        <div
          ref={fieldRef}
          data-slot="multi-select"
          data-disabled={disabled || undefined}
          data-invalid={invalid || undefined}
          onMouseDown={(e) => {
            if (disabled || e.target === inputRef.current) return;
            e.preventDefault();
            inputRef.current?.focus();
            setOpen(true);
          }}
          className={cn(
            "flex min-h-9 w-full min-w-0 cursor-text items-center gap-1 rounded-lg bg-background py-1 ps-1.5 pe-1 text-sm k-raise transition-[box-shadow] duration-150",
            "focus-within:ring-3 focus-within:ring-ring/25",
            "data-invalid:shadow-none data-invalid:ring-1 data-invalid:ring-destructive data-invalid:focus-within:ring-3 data-invalid:focus-within:ring-destructive/25",
            "data-disabled:cursor-not-allowed data-disabled:opacity-45",
            className,
          )}
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
          <AnimatePresence initial={false} mode="popLayout">
            {shown.map((v) => (
              <motion.span
                key={v}
                layout={!reduced}
                data-slot="multi-select-chip"
                initial={{ opacity: 0, scale: reduced ? 1 : 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: reduced ? 1 : 0.85 }}
                transition={reduced ? { duration: DUR.fast } : liquidSpring}
                className="inline-flex h-6 max-w-40 min-w-0 items-center gap-0.5 rounded-md bg-muted ps-2 pe-0.5 text-xs font-medium text-foreground"
              >
                <span className="truncate" title={labelOf(v)}>
                  {labelOf(v)}
                </span>
                <button
                  type="button"
                  data-slot="multi-select-chip-remove"
                  data-sound="tap"
                  aria-label={`Remove ${labelOf(v)}`}
                  disabled={disabled}
                  tabIndex={-1}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => remove(v)}
                  className="grid size-5 shrink-0 place-items-center rounded-[5px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              </motion.span>
            ))}
            {hidden.length > 0 && (
              <motion.span
                key="overflow"
                layout={!reduced}
                data-slot="multi-select-overflow"
                title={hidden.map(labelOf).join(", ")}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="inline-flex h-6 items-center rounded-md bg-secondary px-2 font-mono text-xs text-muted-foreground"
              >
                +{hidden.length}
              </motion.span>
            )}
          </AnimatePresence>
          <input
            ref={inputRef}
            id={baseId}
            role="combobox"
            aria-label={ariaLabel ?? placeholder}
            aria-expanded={open}
            aria-controls={open ? `${baseId}-list` : undefined}
            aria-autocomplete="list"
            aria-activedescendant={open && active ? optionId(active) : undefined}
            aria-invalid={invalid || undefined}
            aria-describedby={selected.length ? `${baseId}-picked` : undefined}
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            value={query}
            placeholder={selected.length ? "" : placeholder}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => !disabled && setOpen(true)}
            onBlur={(e) => {
              const to = e.relatedTarget as Node | null;
              if (to && (fieldRef.current?.contains(to) || listRef.current?.contains(to))) return;
              setOpen(false);
              setQuery("");
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                if (!open) setOpen(true);
                else move(e.key === "ArrowDown" ? 1 : -1);
              } else if (e.key === "Enter") {
                if (open && active) {
                  e.preventDefault();
                  toggle(active);
                }
              } else if (e.key === "Backspace" && query === "" && selected.length) {
                e.preventDefault();
                setSelected((prev) => prev.slice(0, -1));
              } else if (e.key === "Escape") {
                if (open) {
                  e.preventDefault();
                  setOpen(false);
                } else if (query) setQuery("");
              } else if (e.key === "Tab") {
                setOpen(false);
              }
            }}
            className="h-7 w-0 min-w-12 flex-1 bg-transparent px-1.5 outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
          />
          </div>
          <ChevronDown aria-hidden className={cn("me-1 size-4 shrink-0 self-center text-muted-foreground transition-transform duration-150", open && "rotate-180")} />
          <span id={`${baseId}-picked`} className="sr-only">
            {selected.length} selected: {selected.map(labelOf).join(", ")}
          </span>
        </div>
      </PopoverPrimitive.Anchor>

      <PopoverPrimitive.Portal forceMount>
        <AnimatePresence>
          {open && (
            <PopoverPrimitive.Content
              forceMount
              asChild
              align="start"
              sideOffset={6}
              collisionPadding={12}
              onOpenAutoFocus={(e) => e.preventDefault()}
              onCloseAutoFocus={(e) => e.preventDefault()}
              onInteractOutside={(e) => fieldRef.current?.contains(e.target as Node) && e.preventDefault()}
            >
              <motion.div
                data-slot="multi-select-content"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
                transition={{ duration: DUR.fast, ease: EASE }}
                className="z-50 w-(--radix-popover-trigger-width) max-w-[calc(100vw-1.5rem)] origin-(--radix-popover-content-transform-origin) overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-flyout outline-none"
              >
                {full && (
                  <p className="border-b border-border-faint px-3 py-2 text-xs text-muted-foreground">
                    Up to {maxCount} picked. Remove one to choose another.
                  </p>
                )}
                <div ref={listRef} id={`${baseId}-list`} role="listbox" aria-multiselectable data-slot="multi-select-list" className="max-h-64 overflow-y-auto overscroll-contain p-1">
                  {filtered.length === 0 && (
                    <div data-slot="multi-select-empty" className="px-3 py-6 text-center text-sm text-muted-foreground">
                      {emptyText}
                    </div>
                  )}
                  {filtered.map((g, gi) => (
                    <div key={g.label || gi} role="group" aria-label={g.label || undefined} className={cn(gi > 0 && "mt-1 border-t border-border-faint pt-1")}>
                      {g.label && <div className="px-2 pt-2 pb-1 text-xs text-muted-foreground">{g.label}</div>}
                      {g.options.map((o) => {
                        const on = selected.includes(o.value);
                        const off = isDisabled(o);
                        return (
                          <div
                            key={o.value}
                            id={optionId(o.value)}
                            role="option"
                            aria-selected={on}
                            aria-disabled={off || undefined}
                            data-slot="multi-select-option"
                            data-active={active === o.value || undefined}
                            data-disabled={off || undefined}
                            data-sound={on ? "toggleOff" : "toggleOn"}
                            onMouseDown={(e) => e.preventDefault()}
                            onPointerMove={() => !off && active !== o.value && setActive(o.value)}
                            onClick={() => !off && toggle(o.value)}
                            className="flex cursor-default items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-foreground-2 select-none data-active:bg-accent data-active:text-foreground aria-selected:text-foreground data-disabled:cursor-not-allowed data-disabled:opacity-45"
                          >
                            <span
                              aria-hidden
                              className={cn(
                                "grid size-4 shrink-0 place-items-center rounded-[4px] border transition-colors duration-150",
                                on ? "border-primary bg-primary text-primary-foreground" : "border-strong bg-background",
                              )}
                            >
                              {on && <Check weight="bold" className="size-3" />}
                            </span>
                            <span className="min-w-0 flex-1 truncate" title={o.label}>
                              {o.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </motion.div>
            </PopoverPrimitive.Content>
          )}
        </AnimatePresence>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
