// Filter Chips (Kobra): filter chips that join into one track as neighbours are chosen, after
// Spotify's library. Unselected chips are outlined; a selected chip fills with a tone, and when its
// neighbour is selected too the gap between them closes and the facing corners square off, so a
// run of selections reads as one continuous track. Gaps and corners move on a critically damped
// spring (motion layout). Counts sit in small circles. One tab stop: arrows (Home / End) move
// between chips, Space / Enter toggle. Chips wrap on narrow screens; `clearable` adds a leading
// clear button while anything is selected.
import { useRef, useState, type HTMLAttributes, type KeyboardEvent } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { X } from "@/components/icons-kobra";
import { cn, DUR, EASE, morphSpring, useReducedMotion } from "./_shared";

export interface FilterChipItem {
  label: string;
  value: string;
  count?: number;
  disabled?: boolean;
}

export interface FilterChipsProps extends Omit<HTMLAttributes<HTMLDivElement>, "onChange"> {
  items: FilterChipItem[];
  value: string[];
  onChange: (value: string[]) => void;
  /** Show a clear (×) chip at the start while anything is selected. */
  clearable?: boolean;
}

// Half the chip height: a full round end, and the spring is visible all the way to square.
const R = "16px";
const SQ = "0px";
const GAP = 8;

export function FilterChips({ items, value, onChange, clearable = false, className, "aria-label": ariaLabel = "Filters", ...props }: FilterChipsProps) {
  const reduced = useReducedMotion();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [focus, setFocus] = useState(0);
  const selected = new Set(value);
  const on = (i: number) => i >= 0 && i < items.length && selected.has(items[i]!.value);
  const spring = reduced ? { duration: 0 } : morphSpring;

  function toggle(v: string) {
    // Keep the caller's order stable: selections follow the items' order.
    const next = selected.has(v) ? value.filter((x) => x !== v) : items.map((it) => it.value).filter((x) => x === v || selected.has(x));
    onChange(next);
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const enabled = items.map((it, k) => (it.disabled ? -1 : k)).filter((k) => k >= 0);
    const pos = enabled.indexOf(i);
    let to: number | undefined;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") to = enabled[(pos + 1) % enabled.length];
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") to = enabled[(pos - 1 + enabled.length) % enabled.length];
    else if (e.key === "Home") to = enabled[0];
    else if (e.key === "End") to = enabled[enabled.length - 1];
    if (to === undefined) return;
    e.preventDefault();
    setFocus(to);
    refs.current[to]?.focus();
  }

  if (!items.length) {
    return (
      <div data-slot="filter-chips" className={cn("text-sm text-tertiary", className)} {...props}>
        No filters
      </div>
    );
  }

  const tabStop = items[focus] && !items[focus]!.disabled ? focus : Math.max(0, items.findIndex((it) => !it.disabled));

  return (
    <div data-slot="filter-chips" role="group" aria-label={ariaLabel} className={cn("flex min-w-0 flex-wrap items-center gap-y-2", className)} {...props}>
      <LayoutGroup>
        <AnimatePresence initial={false} mode="popLayout">
          {clearable && value.length > 0 && (
            <motion.button
              key="clear"
              layout="position"
              type="button"
              data-slot="filter-chips-clear"
              aria-label="Clear filters"
              data-sound="tap"
              onClick={() => {
                onChange([]);
                refs.current[tabStop]?.focus();
              }}
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
              transition={{ duration: DUR.base, ease: EASE }}
              className="me-2 grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-muted text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring/50"
            >
              <X weight="bold" className="size-3.5" />
            </motion.button>
          )}
        </AnimatePresence>
        {items.map((it, i) => {
          const isOn = on(i);
          const joinPrev = isOn && on(i - 1);
          const joinNext = isOn && on(i + 1);
          // Trailing space closes up when this chip and the next are both on (end-of-line space is invisible when wrapping).
          const gap = i === items.length - 1 || joinNext ? 0 : GAP;
          return (
            <motion.button
              key={it.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              layout="position"
              transition={{ layout: spring }}
              type="button"
              data-slot="filter-chips-item"
              data-state={isOn ? "on" : "off"}
              aria-pressed={isOn}
              disabled={it.disabled}
              tabIndex={i === tabStop ? 0 : -1}
              data-sound={isOn ? "toggleOff" : "toggleOn"}
              onFocus={() => setFocus(i)}
              onKeyDown={(e) => onKeyDown(e, i)}
              onClick={() => toggle(it.value)}
              style={{ marginInlineEnd: gap }}
              className={cn(
                "group/chip relative isolate inline-flex h-8 max-w-full shrink-0 cursor-pointer items-center gap-1.5 px-3.5 text-sm whitespace-nowrap outline-none select-none",
                "transition-[color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                "focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring/50",
                "disabled:cursor-not-allowed disabled:opacity-40",
                it.count != null && "pe-1.5",
                isOn ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {/* The face: an outline when off, a tone fill when on; joined faces drop the seam and square the facing corners. */}
              <motion.span
                aria-hidden
                className={cn(
                  "absolute inset-0 -z-10 border transition-[background-color,border-color] duration-150",
                  isOn ? "border-strong bg-secondary" : "border-border bg-transparent group-hover/chip:border-strong",
                  joinPrev && "border-s-0",
                  joinNext && "border-e-0",
                  "group-active/chip:scale-[0.97] motion-reduce:group-active/chip:scale-100",
                )}
                initial={false}
                animate={{
                  borderStartStartRadius: joinPrev ? SQ : R,
                  borderEndStartRadius: joinPrev ? SQ : R,
                  borderStartEndRadius: joinNext ? SQ : R,
                  borderEndEndRadius: joinNext ? SQ : R,
                  // Joined faces overlap by a hair so no seam shows between them.
                  marginInlineStart: joinPrev ? -0.5 : 0,
                }}
                transition={spring}
              />
              <span className="min-w-0 truncate" title={it.label.length > 24 ? it.label : undefined}>
                {it.label}
              </span>
              {it.count != null && (
                <span
                  aria-label={`${it.count} items`}
                  className={cn(
                    "grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-medium tabular-nums transition-colors duration-150",
                    isOn ? "k-raise bg-background text-foreground" : "bg-muted text-muted-foreground",
                  )}
                >
                  {it.count}
                </span>
              )}
            </motion.button>
          );
        })}
      </LayoutGroup>
    </div>
  );
}
