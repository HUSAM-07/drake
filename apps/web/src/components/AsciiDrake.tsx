import { Check, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { DRAKE_ASCII } from "./drake-ascii";
import { DRAKE_NAH, DRAKE_YEAH } from "./drake-meme-ascii";

const RAMP = " .:-=+*#%@";
const widthOf = (art: string) => Math.max(...art.split("\n").map((l) => l.length));

/**
 * ASCII art that "breathes": a handful of glyphs shift one step along the shading ramp
 * every tick, so it never sits perfectly still (it's always on). Sized to its container
 * with container-query units. Everything stops under prefers-reduced-motion.
 */
export function AsciiArt({ art, delay = 0, embers = false, className = "" }: { art: string; delay?: number; embers?: boolean; className?: string }) {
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
        className="ascii-drake m-0 font-mono leading-[1.02] font-bold whitespace-pre"
        style={{ fontSize: `calc(100cqw / ${(cols * 0.602).toFixed(2)})` }}
      >
        {text}
      </motion.pre>
      {!reduce && (
        <motion.div
          initial={{ top: "0%", opacity: 1 }}
          animate={{ top: "100%", opacity: 0 }}
          transition={{ duration: 1.4, delay, ease: [0.32, 0.72, 0, 1] }}
          className="pointer-events-none absolute inset-x-0 h-[3px] bg-gradient-to-r from-transparent via-[#ffd60a] to-transparent shadow-[0_0_24px_6px_rgb(255_149_0/0.6)]"
        />
      )}
      {embers && !reduce && (
        <div className="pointer-events-none absolute top-[64%] right-[4%] h-0 w-0">
          {Array.from({ length: 14 }).map((_, i) => (
            <span key={i} className="ember absolute font-mono font-bold" style={{ animationDelay: `${(i * 0.37) % 4}s`, ["--dy" as string]: `${(i % 5) * 9 - 22}px`, ["--dx" as string]: `${60 + (i % 4) * 34}px` }}>
              {["*", "+", "·", "°", "~"][i % 5]}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** The ASCII dragon mascot (kept as a fallback hero). */
export function AsciiDrake({ className = "" }: { className?: string }) {
  return (
    <div className={`relative w-[min(100%,700px)] ${className}`}>
      <div className="absolute inset-[12%] -z-10 rounded-full bg-[#ff9500] opacity-30 blur-[80px] dark:opacity-40" />
      <AsciiArt art={DRAKE_ASCII} embers />
    </div>
  );
}

/** The hero meme: a "Drakeposting" two-panel in ASCII. Nah to agents that sleep, yeah to the always-on one. */
export function DrakePosting({ nah, yeah }: { nah: string; yeah: string }) {
  const row = (art: string, label: string, tone: "nah" | "yeah", delay: number) => (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 220, damping: 26, delay }}
      className="grid grid-cols-[1.55fr_1fr] items-center"
    >
      <div className="relative p-3 sm:p-4">
        <div className="absolute inset-[15%] -z-10 rounded-full bg-[#ff9500] opacity-25 blur-[60px]" />
        <AsciiArt art={art} delay={delay + 0.1} />
      </div>
      <div className="relative flex h-full flex-col justify-center gap-2 border-l border-line p-4 sm:p-6">
        <span className={`inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-bold ${tone === "nah" ? "bg-red/15 text-red" : "bg-green/15 text-green"}`}>
          {tone === "nah" ? <X size={12} strokeWidth={3.2} /> : <Check size={12} strokeWidth={3.2} />}
          {tone}
        </span>
        <span className={`text-[16px] leading-[1.2] font-bold tracking-[-0.025em] sm:text-[22px] ${tone === "nah" ? "text-muted line-through decoration-red/60 decoration-2" : ""}`}>{label}</span>
      </div>
    </motion.div>
  );
  return (
    <div className="glass w-full max-w-[680px] overflow-hidden rounded-[var(--radius-2xl)]">
      <div className="relative">
        {row(nah, "Agents that clock out when you close the laptop", "nah", 0.1)}
        <div className="h-px bg-line" />
        {row(yeah, "Drake, the always\u2011on agent", "yeah", 0.35)}
      </div>
    </div>
  );
}

export const DRAKE_MEME = { nah: DRAKE_NAH, yeah: DRAKE_YEAH };
