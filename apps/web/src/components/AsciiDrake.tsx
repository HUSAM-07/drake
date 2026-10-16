import { motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { DRAKE_ASCII } from "./drake-ascii";

const RAMP = " .:-=+*#%@";
const COLS = Math.max(...DRAKE_ASCII.split("\n").map((l) => l.length));

/**
 * Drake, drawn in ASCII. It "breathes": a handful of glyphs shift one step along the
 * shading ramp every tick, so the dragon never sits perfectly still (it's always on).
 * Embers drift out of the jaw. Everything stops under prefers-reduced-motion.
 */
export function AsciiDrake({ className = "" }: { className?: string }) {
  const reduce = useReducedMotion();
  const [art, setArt] = useState(DRAKE_ASCII);
  const cells = useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i < DRAKE_ASCII.length; i++) if (DRAKE_ASCII[i] !== " " && DRAKE_ASCII[i] !== "\n") out.push(i);
    return out;
  }, []);

  useEffect(() => {
    if (reduce) return;
    const base = DRAKE_ASCII.split("");
    const t = setInterval(() => {
      const next = base.slice();
      for (let k = 0; k < 70; k++) {
        const i = cells[(Math.random() * cells.length) | 0];
        const level = RAMP.indexOf(base[i]);
        const shift = Math.random() < 0.5 ? -1 : 1;
        next[i] = RAMP[Math.min(RAMP.length - 1, Math.max(1, level + shift))];
      }
      setArt(next.join(""));
    }, 160);
    return () => clearInterval(t);
  }, [cells, reduce]);

  return (
    <div className={`relative w-fit max-w-full select-none ${className}`} aria-hidden>
      {/* warm glow behind the head */}
      <div className="absolute inset-[12%] -z-10 rounded-full bg-[#ff9500] opacity-30 blur-[80px] dark:opacity-40" />
      <motion.pre
        initial={reduce ? false : { clipPath: "inset(0 0 100% 0)" }}
        animate={{ clipPath: "inset(0 0 0% 0)" }}
        transition={{ duration: 1.6, ease: [0.32, 0.72, 0, 1] }}
        className="ascii-drake m-0 font-mono leading-[1.02] font-bold whitespace-pre"
        style={{ fontSize: `min(10px, calc((100vw - 40px) / ${(COLS * 0.6).toFixed(1)}))` }}
      >
        {art}
      </motion.pre>
      {/* scanline that sweeps once while the art boots */}
      {!reduce && (
        <motion.div
          initial={{ top: "0%", opacity: 1 }}
          animate={{ top: "100%", opacity: 0 }}
          transition={{ duration: 1.6, ease: [0.32, 0.72, 0, 1] }}
          className="pointer-events-none absolute inset-x-0 h-[3px] bg-gradient-to-r from-transparent via-[#ffd60a] to-transparent shadow-[0_0_24px_6px_rgb(255_149_0/0.6)]"
        />
      )}
      {/* embers out of the jaw */}
      {!reduce && (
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
