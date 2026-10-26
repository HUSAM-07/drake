// Inline Citations (Kobra): sources cited inside a reply. A compact chip after a sentence (the
// first source's monogram tile and site name, "+2" when several) opens a card on hover, keyboard
// focus or tap: the source's title, domain and snippet, with prev / next when there are several.
// Favicons are drawn as monogram tiles (or a mark you pass as `icon`); no third-party favicon
// service is hotlinked. The card is a Radix Popover: Esc closes it, Enter opens it and moves focus
// inside so the arrows and links are reachable by keyboard.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { CaretLeft, ChevronRight, ExternalLink } from "@/components/icons-kobra";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";

export interface CitationSource {
  /** The page's title. */
  title: string;
  /** Full URL; the domain is derived from it. */
  url: string;
  /** Short name on the chip ("Wikipedia"). Defaults to the domain without www. */
  site?: string;
  /** A sentence or two from the page. */
  snippet?: string;
  /** A mark to use instead of the monogram tile (e.g. a ServiceIcon). */
  icon?: ReactNode;
}

/** "https://www.bbc.com/news/x" → "bbc.com". */
export function citationDomain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function citationSite(source: CitationSource) {
  return source.site ?? citationDomain(source.url);
}

/** A round monogram tile standing in for a favicon. */
export function CitationMonogram({ source, size = 12, className }: { source: CitationSource; size?: number; className?: string }) {
  const letter = citationSite(source).trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      aria-hidden
      data-slot="citation-monogram"
      className={cn("relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground/10 leading-none font-semibold text-muted-foreground [&_svg]:size-[80%] [&_img]:size-[80%]", className)}
      style={{ width: size, height: size, fontSize: Math.max(7, Math.round(size * 0.62)) }}
    >
      {source.icon ?? letter}
    </span>
  );
}

export interface InlineCitationsProps {
  sources: CitationSource[];
  className?: string;
}

type OpenReason = "hover" | "focus" | "click" | null;

/** One citation chip with its source card. Place it right after the sentence it supports. */
export function InlineCitations({ sources, className }: InlineCitationsProps) {
  const reduced = useReducedMotion();
  const [reason, setReason] = useState<OpenReason>(null);
  const [index, setIndex] = useState(0);
  const closeTimer = useRef<number | undefined>(undefined);
  const openTimer = useRef<number | undefined>(undefined);
  const contentRef = useRef<HTMLDivElement>(null);
  const open = reason !== null;

  useEffect(() => () => {
    window.clearTimeout(closeTimer.current);
    window.clearTimeout(openTimer.current);
  }, []);

  if (sources.length === 0) return null;
  const first = sources[0]!;
  const current = sources[Math.min(index, sources.length - 1)]!;
  const label = sources.length === 1 ? `Source: ${citationSite(first)}` : `${sources.length} sources: ${sources.map(citationSite).join(", ")}`;

  const cancelClose = () => window.clearTimeout(closeTimer.current);
  const scheduleClose = () => {
    window.clearTimeout(openTimer.current);
    cancelClose();
    closeTimer.current = window.setTimeout(() => setReason((r) => (r === "hover" || r === "focus" ? null : r)), 160);
  };
  const setOpen = (next: boolean) => {
    if (!next) {
      setReason(null);
      setIndex(0);
    }
  };
  const step = (d: number) => setIndex((i) => (i + d + sources.length) % sources.length);

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          data-slot="inline-citation"
          data-state={open ? "open" : "closed"}
          data-sound="open"
          aria-label={label}
          className={cn(
            "group/cite ms-1 inline-flex max-w-40 cursor-pointer items-center gap-1 rounded-full bg-foreground/7 py-0.5 ps-1 pe-1.5 align-middle text-[11px] leading-4 text-muted-foreground select-none outline-none",
            "transition-colors duration-150 hover:bg-primary hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-primary data-[state=open]:text-primary-foreground",
            className,
          )}
          onPointerEnter={(e) => {
            if (e.pointerType !== "mouse") return;
            cancelClose();
            if (open) return;
            openTimer.current = window.setTimeout(() => setReason("hover"), 120);
          }}
          onPointerLeave={(e) => e.pointerType === "mouse" && reason !== "click" && scheduleClose()}
          onFocus={(e) => {
            if (!open && e.currentTarget.matches(":focus-visible")) setReason("focus");
          }}
          onBlur={(e) => {
            if (reason === "focus" && !contentRef.current?.contains(e.relatedTarget as Node)) scheduleClose();
          }}
          onClick={(e) => {
            e.preventDefault();
            window.clearTimeout(openTimer.current);
            if (reason === "click") setOpen(false);
            else {
              setReason("click");
              // Already open from hover or focus: move focus into the card for the arrows.
              requestAnimationFrame(() => contentRef.current?.querySelector<HTMLElement>("a,button")?.focus());
            }
          }}
        >
          <CitationMonogram source={first} className="group-hover/cite:bg-primary-foreground/20 group-hover/cite:text-primary-foreground group-data-[state=open]/cite:bg-primary-foreground/20 group-data-[state=open]/cite:text-primary-foreground" />
          <span className="truncate">{citationSite(first)}</span>
          {sources.length > 1 && <span className="opacity-60">+{sources.length - 1}</span>}
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          ref={contentRef}
          data-slot="inline-citation-card"
          side="top"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          onOpenAutoFocus={(e) => {
            if (reason !== "click") e.preventDefault();
          }}
          onPointerEnter={cancelClose}
          onPointerLeave={(e) => e.pointerType === "mouse" && reason === "hover" && scheduleClose()}
          className="z-50 w-72 max-w-[calc(100vw-24px)] rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-flyout outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-safe:data-[state=open]:zoom-in-95"
        >
          <div className="flex items-center gap-2">
            <CitationMonogram source={current} size={16} />
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{citationSite(current)}</span>
            {sources.length > 1 && (
              <div className="-me-1 flex shrink-0 items-center gap-0.5">
                <button type="button" data-sound="select" aria-label="Previous source" onClick={() => step(-1)} className="grid size-6 place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                  <CaretLeft size={12} weight="bold" />
                </button>
                <span className="min-w-7 text-center font-mono text-[11px] text-tertiary tabular-nums" aria-live="polite">
                  {index + 1}/{sources.length}
                </span>
                <button type="button" data-sound="select" aria-label="Next source" onClick={() => step(1)} className="grid size-6 place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                  <ChevronRight size={12} weight="bold" />
                </button>
              </div>
            )}
          </div>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={index}
              initial={reduced ? { opacity: 0 } : { opacity: 0, filter: "blur(3px)" }}
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0 }}
              transition={{ duration: DUR.fast, ease: EASE }}
              className="mt-2"
            >
              <a
                href={current.url}
                target="_blank"
                rel="noreferrer noopener"
                className="group/link inline-flex max-w-full items-start gap-1 rounded-sm text-sm leading-snug font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="line-clamp-2">{current.title}</span>
                <ExternalLink size={12} className="mt-1 shrink-0 text-tertiary group-hover/link:text-foreground" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
              <div className="mt-0.5 truncate font-mono text-[11px] text-tertiary">{citationDomain(current.url)}</div>
              {current.snippet && <p className="mt-2 line-clamp-4 text-[13px] leading-relaxed text-muted-foreground">{current.snippet}</p>}
            </motion.div>
          </AnimatePresence>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/** Alias for a single chip. */
export const InlineCitation = InlineCitations;
