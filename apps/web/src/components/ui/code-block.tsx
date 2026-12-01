// Code Block, from cult-ui (cult-ui.com/docs/components/code-block): a snippet with a copy button,
// and optional tabs (npm / pnpm / bun…) with a sliding underline. Local changes (docs/DESIGN.md,
// "Cult UI"): semantic tokens instead of zinc, icons from the registry, `size="sm"` for one-line
// commands inside the app, the copy button is always visible (touch has no hover), and tabs are
// WAI-ARIA tabs (one tab stop, arrows and Home/End).
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { Check, Copy } from "@/components/icons";
import { cn } from "@/lib/utils";

export interface CodeTab {
  label: string;
  code: string;
  language?: string;
}

export interface CodeBlockProps {
  tabs?: CodeTab[];
  code?: string;
  language?: string;
  /** "sm": one-line commands in the app (smaller type, tighter padding). */
  size?: "sm" | "md";
  className?: string;
}

export function CodeBlock({ tabs, code, language = "bash", size = "md", className }: CodeBlockProps) {
  const [activeTab, setActiveTab] = useState(0);
  const [copied, setCopied] = useState(false);
  const [direction, setDirection] = useState(0);
  const tabsRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const content = useMemo(() => (tabs?.length ? tabs : code ? [{ label: language, code, language }] : []), [tabs, code, language]);
  const current = content[activeTab]?.code ?? "";
  const sm = size === "sm";

  const measure = useCallback(() => {
    const box = tabsRef.current;
    const el = tabRefs.current[activeTab];
    if (!box || !el) return;
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    setIndicator({ left: r.left - b.left, width: r.width });
  }, [activeTab]);

  useLayoutEffect(() => {
    measure();
    if (!tabsRef.current) return;
    const ro = new ResizeObserver(measure);
    ro.observe(tabsRef.current);
    return () => ro.disconnect();
  }, [measure]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(current);
    } catch {
      return;
    }
    setCopied(true);
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 2000);
  };

  const select = (i: number) => {
    setDirection(i > activeTab ? 1 : -1);
    setActiveTab(i);
  };

  const onKey = (e: KeyboardEvent) => {
    const last = content.length - 1;
    const next = { ArrowRight: activeTab === last ? 0 : activeTab + 1, ArrowLeft: activeTab === 0 ? last : activeTab - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    select(next);
    tabRefs.current[next]?.focus();
  };

  if (!content.length) return null;
  const tabbed = content.length > 1;

  return (
    <div className={cn("relative overflow-hidden border border-border bg-card text-foreground", sm ? "rounded-xl p-px" : "rounded-2xl p-0.5", className)} data-slot="code-block">
      {tabbed && (
        <div role="tablist" aria-label="Variants" onKeyDown={onKey} className="flex min-w-0 overflow-x-auto overflow-y-hidden text-[12px] leading-6">
          <div ref={tabsRef} className="relative flex gap-1 px-2">
            {content.map((tab, i) => (
              <button
                key={`${tab.label}-${i}`}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                aria-selected={activeTab === i}
                tabIndex={activeTab === i ? 0 : -1}
                onClick={() => select(i)}
                className={cn(
                  "relative my-1 mb-1.5 rounded-lg px-1.5 font-medium whitespace-nowrap transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50",
                  activeTab === i ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
            {indicator && (
              <motion.div
                aria-hidden
                className="pointer-events-none absolute bottom-0 h-0.5 rounded-full bg-brand"
                initial={false}
                animate={{ left: indicator.left, width: indicator.width }}
                transition={{ type: "spring", stiffness: 500, damping: 35 }}
              />
            )}
          </div>
        </div>
      )}

      <div className="relative">
        <motion.button
          type="button"
          onClick={copy}
          whileTap={{ scale: 0.95 }}
          aria-label={copied ? "Copied" : tabbed ? `Copy the ${content[activeTab].label} command` : current.includes("\n") ? "Copy code" : `Copy ${current}`}
          className={cn(
            "absolute z-10 flex items-center gap-1.5 rounded-lg border border-border bg-background/80 font-medium text-muted-foreground backdrop-blur-sm transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
            sm ? "top-1/2 right-1.5 -translate-y-1/2 p-1.5 text-[11px]" : "top-2 right-2 px-2 py-1.5 text-[12px]",
          )}
        >
          <span className="relative size-3.5">
            <motion.span initial={false} animate={{ scale: copied ? 0 : 1, opacity: copied ? 0 : 1, rotate: copied ? 90 : 0 }} transition={{ duration: 0.2 }} className="absolute inset-0">
              <Copy className="size-full" />
            </motion.span>
            <motion.span initial={false} animate={{ scale: copied ? 1 : 0, opacity: copied ? 1 : 0, rotate: copied ? 0 : -90 }} transition={{ duration: 0.2 }} className="absolute inset-0 text-success">
              <Check className="size-full" />
            </motion.span>
          </span>
          {!sm && <span>{copied ? "Copied" : "Copy"}</span>}
        </motion.button>
        <pre className={cn("m-0 overflow-x-auto bg-background font-mono leading-relaxed", sm ? "rounded-[11px] py-2 pr-11 pl-3 text-[12px]" : "p-4 pr-24 text-[13px]", !sm && (tabbed ? "rounded-b-[14px] rounded-t-lg" : "rounded-[14px]"))}>
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.code
              key={activeTab}
              custom={direction}
              initial={{ opacity: 0, x: direction > 0 ? 20 : -20, filter: "blur(4px)" }}
              animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, x: direction > 0 ? -20 : 20, filter: "blur(4px)" }}
              transition={{ duration: 0.15, ease: "easeOut" }}
              className="block whitespace-pre"
            >
              {current}
            </motion.code>
          </AnimatePresence>
        </pre>
      </div>
    </div>
  );
}
