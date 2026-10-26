// Image Generation (Kobra): a canvas forming while an image is generated. Dot clouds bloom
// from two corners and spread across the frame as progress climbs (big dots at the core, finer
// ones at the edge), a resolution chip sits top right and a progress chip bottom left. Pass
// `progress` (0–100) to drive it; without one it counts itself over `duration`. At 100, `src`
// fades in through the dots. Loops pause offscreen; under reduced motion there are no clouds,
// only the progress text, then the image.
import "./styles/image-generation.css";
import { useEffect, useRef, useState } from "react";
import { motion, useInView, useSpring, useTransform, type MotionValue } from "motion/react";
import { cn, EASE, useReducedMotion } from "./_shared";

export interface ImageGenerationProps {
  /** Shown in the top chip; also sets the frame's aspect ratio ("1024 × 768"). */
  resolution?: string;
  /** 0–100. Leave it out and the canvas counts itself. */
  progress?: number;
  /** How long the self-count takes, in ms. */
  duration?: number;
  /** The finished image, revealed at 100%. */
  src?: string;
  alt?: string;
  /** Called once the image (or 100%, without one) is in. */
  onDone?: () => void;
  className?: string;
}

// Three cloud layers: dot size, and how far each reaches relative to the bloom.
const LAYERS = [
  { dot: 1.9, reach: 0.45 },
  { dot: 1.35, reach: 0.72 },
  { dot: 0.9, reach: 1 },
];

function useCloudMask(p: MotionValue<number>, reach: number) {
  return useTransform(p, (v) => {
    const r = (0.22 + (v / 100) * 1.05) * reach * 100;
    const g = (at: string) => `radial-gradient(ellipse ${r}% ${r * 1.15}% at ${at}, black 0%, color-mix(in oklab, black 75%, transparent) 35%, color-mix(in oklab, black 25%, transparent) 70%, transparent 100%)`;
    return `${g("0% 0%")}, ${g("100% 100%")}`;
  });
}

export function ImageGeneration({ resolution = "1024 × 768", progress, duration = 7000, src, alt = "", onDone, className }: ImageGenerationProps) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.1 });
  const [self, setSelf] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const controlled = progress !== undefined;
  const value = Math.max(0, Math.min(100, Math.round(controlled ? progress : self)));

  // Self-count: quick at first, slower near the end, in uneven steps.
  useEffect(() => {
    if (controlled || self >= 100 || !inView) return;
    const id = window.setTimeout(() => {
      setSelf((s) => {
        const left = 100 - s;
        const step = Math.max(1, Math.round(left * (0.04 + Math.random() * 0.08)));
        return Math.min(100, s + step);
      });
    }, (duration / 40) * (0.6 + Math.random() * 0.8));
    return () => window.clearTimeout(id);
  }, [controlled, self, inView, duration]);

  const ratio = (() => {
    const m = resolution.match(/(\d+)\s*[×x*]\s*(\d+)/);
    return m ? Number(m[1]) / Number(m[2]) : 4 / 3;
  })();

  const spring = useSpring(value, { stiffness: 50, damping: 18 });
  useEffect(() => {
    if (reduced) spring.jump(value);
    else spring.set(value);
  }, [value, reduced, spring]);
  const m0 = useCloudMask(spring, LAYERS[0]!.reach);
  const m1 = useCloudMask(spring, LAYERS[1]!.reach);
  const m2 = useCloudMask(spring, LAYERS[2]!.reach);
  const masks = [m0, m1, m2];

  const finished = value >= 100 && (!src || loaded);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    if (finished) doneRef.current?.();
  }, [finished]);

  return (
    <div
      ref={ref}
      data-slot="image-generation"
      data-state={finished ? "done" : "generating"}
      data-paused={!inView || undefined}
      className={cn("relative w-full max-w-80 min-w-0 overflow-hidden rounded-2xl bg-muted", className)}
      style={{ aspectRatio: ratio }}
    >
      <div role="img" aria-label={finished && src ? alt || `Generated ${resolution} image` : `Generating a ${resolution} image`} className="absolute inset-0">
        {src && (
          <motion.img
            src={src}
            alt=""
            draggable={false}
            onLoad={() => setLoaded(true)}
            className="absolute inset-0 size-full object-cover"
            initial={false}
            animate={finished ? { opacity: 1, filter: "blur(0px)", scale: 1 } : { opacity: 0, filter: reduced ? "blur(0px)" : "blur(14px)", scale: reduced ? 1 : 1.04 }}
            transition={{ duration: reduced ? 0.25 : 1.1, ease: EASE }}
          />
        )}
        {!reduced && (
          <motion.div aria-hidden className="absolute inset-0.5" animate={{ opacity: finished && src ? 0 : 1 }} transition={{ duration: 1.2, ease: EASE, delay: finished ? 0.15 : 0 }}>
            <span className="k-dots absolute inset-0 opacity-30" />
            {LAYERS.map((l, i) => (
              <motion.span
                key={i}
                className="k-imggen-cloud absolute inset-0"
                style={{
                  backgroundImage: `radial-gradient(circle, var(--foreground) ${l.dot}px, transparent ${l.dot + 0.5}px)`,
                  backgroundSize: "8px 8px",
                  maskImage: masks[i],
                  WebkitMaskImage: masks[i],
                }}
              />
            ))}
          </motion.div>
        )}
      </div>
      <span className="absolute end-2.5 top-2.5 rounded-full bg-background/70 px-2.5 py-1 font-mono text-xs text-muted-foreground backdrop-blur-sm">{resolution}</span>
      <motion.span
        role="progressbar"
        aria-label="Image progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        className={cn(
          "absolute start-2.5 bottom-2.5 rounded-full bg-background/70 px-2.5 py-1 font-mono text-xs text-muted-foreground tabular-nums backdrop-blur-sm",
          reduced && !finished && "start-1/2 bottom-1/2 translate-y-1/2 -translate-x-1/2 px-3 text-sm",
        )}
        animate={{ opacity: finished && src ? 0 : 1 }}
        transition={{ duration: 0.4, ease: EASE, delay: finished ? 0.4 : 0 }}
      >
        {value}%
      </motion.span>
    </div>
  );
}
