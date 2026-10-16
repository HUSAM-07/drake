import { useMotionValue, useReducedMotion, useSpring, type MotionValue } from "motion/react";
import { useEffect, useRef, type RefObject } from "react";

/**
 * Liquid Glass motion, sourced from the best-known implementations:
 *
 * - Interactive illumination (Apple, WWDC25 "Meet Liquid Glass"): glass lights up
 *   where you touch it. `installSpecular()` tracks the pointer over any `.glass`
 *   surface and feeds --mx/--my/--lit to its rim light and glare (index.css).
 * - Elastic, magnetic surfaces (liquid-glass-react, MIT): inside an activation
 *   zone the control drifts toward the pointer and stretches along that axis,
 *   then springs back. `useElastic()` reimplements that maths with Motion springs.
 * - Jelly press: on press the glass squashes (wider, shorter) and rebounds with
 *   overshoot, like the iOS 26 tab bar and buttons.
 */

const GLASS = ".glass, .btn-glass";

export function installSpecular(): () => void {
  if (matchMedia("(hover: none)").matches) return () => {};
  let current: HTMLElement | null = null;
  const off = (el: HTMLElement | null) => {
    if (!el) return;
    el.style.setProperty("--lit", "0");
  };
  const move = (e: PointerEvent) => {
    const el = (e.target as Element | null)?.closest?.(GLASS) as HTMLElement | null;
    if (el !== current) {
      off(current);
      current = el;
    }
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
    el.style.setProperty("--lit", "1");
  };
  const leave = () => {
    off(current);
    current = null;
  };
  window.addEventListener("pointermove", move, { passive: true });
  document.addEventListener("pointerleave", leave);
  return () => {
    window.removeEventListener("pointermove", move);
    document.removeEventListener("pointerleave", leave);
  };
}

export type Elastic = { x: MotionValue<number>; y: MotionValue<number>; scaleX: MotionValue<number>; scaleY: MotionValue<number>; press: () => void };

/** Magnetic, stretchy glass (after liquid-glass-react's elasticity model). */
export function useElastic(ref: RefObject<HTMLElement | null>, elasticity = 0.2, zone = 120): Elastic {
  const reduce = useReducedMotion();
  const cfg = { stiffness: 300, damping: 18, mass: 0.6 };
  const tx = useMotionValue(0);
  const ty = useMotionValue(0);
  const sx = useMotionValue(1);
  const sy = useMotionValue(1);
  const x = useSpring(tx, cfg);
  const y = useSpring(ty, cfg);
  const scaleX = useSpring(sx, { stiffness: 420, damping: 16, mass: 0.5 });
  const scaleY = useSpring(sy, { stiffness: 420, damping: 16, mass: 0.5 });
  const pressing = useRef(false);

  useEffect(() => {
    if (reduce || matchMedia("(hover: none)").matches) return;
    const onMove = (e: PointerEvent) => {
      const el = ref.current;
      if (!el || pressing.current) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const edge = Math.hypot(Math.max(0, Math.abs(dx) - r.width / 2), Math.max(0, Math.abs(dy) - r.height / 2));
      if (edge > zone) {
        tx.set(0);
        ty.set(0);
        sx.set(1);
        sy.set(1);
        return;
      }
      const fade = 1 - edge / zone;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist;
      const ny = dy / dist;
      const stretch = Math.min(dist / 300, 1) * elasticity * fade;
      tx.set(dx * elasticity * 0.1 * fade);
      ty.set(dy * elasticity * 0.1 * fade);
      sx.set(1 + Math.abs(nx) * stretch * 0.3 - Math.abs(ny) * stretch * 0.15);
      sy.set(1 + Math.abs(ny) * stretch * 0.3 - Math.abs(nx) * stretch * 0.15);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [ref, elasticity, zone, reduce, tx, ty, sx, sy]);

  const press = () => {
    if (reduce) return;
    pressing.current = true;
    // Squash wide and short, then release: the underdamped springs rebound past 1 and settle.
    sx.set(1.1);
    sy.set(0.88);
    setTimeout(() => {
      sx.set(1);
      sy.set(1);
      pressing.current = false;
    }, 110);
  };
  return { x, y, scaleX, scaleY, press };
}

/** "Materialize": Liquid Glass appears by coalescing out of blur, not by fading. */
export const materialize = {
  initial: { opacity: 0, scale: 0.9, filter: "blur(14px)" },
  // `filter` must not linger: any filtered ancestor becomes a backdrop root and
  // switches off the blur of the glass inside it.
  animate: { opacity: 1, scale: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } },
  exit: { opacity: 0, scale: 0.94, filter: "blur(10px)" },
  transition: { type: "spring" as const, stiffness: 380, damping: 26, mass: 0.8 },
};

/** Springs tuned for glass: a little underdamped so shapes overshoot like a liquid. */
export const liquidSpring = { type: "spring" as const, stiffness: 420, damping: 30, mass: 0.8 };
export const morphSpring = { type: "spring" as const, stiffness: 380, damping: 24, mass: 0.9 };
