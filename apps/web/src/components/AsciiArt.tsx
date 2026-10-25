import { motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { SHIP_ASCII } from "./ship-ascii";

const RAMP = " .:-=+*#%@";
const widthOf = (art: string) => Math.max(...art.split("\n").map((l) => l.length));

/**
 * ASCII art that "breathes": a handful of glyphs shift one step along the shading ramp
 * every tick, so it never sits perfectly still (it's always on). Sized to its container
 * with container-query units. Everything stops under prefers-reduced-motion.
 */
export function AsciiArt({ art, delay = 0, className = "" }: { art: string; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  const [text, setText] = useState(art);
  const cols = useMemo(() => widthOf(art), [art]);
  const cells = useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i < art.length; i++) if (art[i] !== " " && art[i] !== "\n") out.push(i);
    return out;
  }, [art]);

  useEffect(() => {
    setText(art);
    if (reduce) return;
    const base = art.split("");
    const n = Math.max(20, Math.round(cells.length / 60));
    const t = setInterval(() => {
      const next = base.slice();
      for (let k = 0; k < n; k++) {
        const i = cells[(Math.random() * cells.length) | 0];
        const level = RAMP.indexOf(base[i]);
        if (level < 0) continue;
        next[i] = RAMP[Math.min(RAMP.length - 1, Math.max(1, level + (Math.random() < 0.5 ? -1 : 1)))];
      }
      setText(next.join(""));
    }, 160);
    return () => clearInterval(t);
  }, [art, cells, reduce]);

  return (
    <div className={`relative w-full select-none [container-type:inline-size] ${className}`} aria-hidden>
      <motion.pre
        initial={reduce ? false : { clipPath: "inset(0 0 100% 0)" }}
        animate={{ clipPath: "inset(0 0 0% 0)" }}
        transition={{ duration: 1.4, delay, ease: [0.32, 0.72, 0, 1] }}
        className="ascii-art m-0 font-mono leading-[1.02] font-bold whitespace-pre"
        style={{ fontSize: `calc(100cqw / ${(cols * 0.602).toFixed(2)})` }}
      >
        {text}
      </motion.pre>
      {!reduce && (
        <motion.div
          initial={{ top: "0%", opacity: 1 }}
          animate={{ top: "100%", opacity: 0 }}
          transition={{ duration: 1.4, delay, ease: [0.32, 0.72, 0, 1] }}
          className="pointer-events-none absolute inset-x-0 h-[3px] bg-gradient-to-r from-transparent via-[var(--foreground)] to-transparent shadow-[0_0_24px_6px_rgb(255_255_255/0.35)]"
        />
      )}
    </div>
  );
}

/** The landing hero: the ship, under sail, in breathing ASCII. */
export function ShipHero() {
  return (
    <div className="w-full overflow-hidden rounded-[var(--radius-lg)] bg-card shadow-[0_0_0_1px_var(--border-strong),0_30px_80px_-40px_rgb(0_0_0/0.9)]">
      <div className="relative px-5 pt-7 pb-4 sm:px-8 sm:pt-9">
        <div className="pointer-events-none absolute inset-[14%] rounded-full bg-[var(--foreground)] opacity-[0.06] blur-[60px]" />
        <AsciiArt art={SHIP_ASCII} delay={0.15} />
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase sm:px-8">
        <span className="inline-flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--foreground)] shadow-[0_0_8px_var(--foreground)]" /> shipwith · always on
        </span>
        <span className="hidden sm:inline">ships while you sleep</span>
      </div>
    </div>
  );
}
