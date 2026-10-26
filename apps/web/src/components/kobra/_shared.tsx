// Shared bits for the Kobra component set (kobra.systems), rebuilt on shipwith's design system:
// semantic tokens only, Phosphor icons from components/icons.tsx, motion from DESIGN.md §6.
// Every component in this folder carries data-slot attributes, takes className, and respects
// prefers-reduced-motion.
import { cloneElement, isValidElement, useCallback, useRef, useState, type ReactElement, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { liquidSpring, morphSpring } from "@/lib/motion";

export { cn, useReducedMotion, liquidSpring, morphSpring };

/** The one easing (--ease-out) and the three durations, in seconds for motion/react. */
export const EASE = [0.22, 1, 0.36, 1] as const;
export const DUR = { fast: 0.15, base: 0.25, slow: 0.4 } as const;

/** A short fade-and-rise for things appearing; collapses to a fade under reduced motion. */
export function enter(reduced: boolean | null, y = 4) {
  return {
    initial: reduced ? { opacity: 0 } : { opacity: 0, y, scale: 0.98 },
    animate: reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 },
    exit: reduced ? { opacity: 0 } : { opacity: 0, y, scale: 0.98 },
    transition: { duration: reduced ? 0 : DUR.fast, ease: EASE },
  };
}

/**
 * Controlled-or-uncontrolled state (Kobra's value / defaultValue / onValueChange triple).
 * Pass `value` to control it; otherwise it keeps its own state seeded from `defaultValue`.
 */
export function useControllableState<T>({
  value,
  defaultValue,
  onChange,
}: {
  value?: T;
  defaultValue: T;
  onChange?: (next: T) => void;
}): [T, (next: T | ((prev: T) => T)) => void] {
  const [inner, setInner] = useState<T>(defaultValue);
  const controlled = value !== undefined;
  const current = controlled ? (value as T) : inner;
  const ref = useRef(current);
  ref.current = current;
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const resolved = typeof next === "function" ? (next as (p: T) => T)(ref.current) : next;
      if (Object.is(resolved, ref.current)) return;
      if (!controlled) setInner(resolved);
      onChange?.(resolved);
    },
    [controlled, onChange],
  );
  return [current, set];
}

/**
 * Kobra's `render` prop: swap the element a part draws (`render={<a href="/x" />}`), keeping its
 * props and classes. Without one, the default tag renders.
 */
export type RenderProp = ReactElement<Record<string, unknown>>;
export function renderElement(
  render: RenderProp | undefined,
  Default: keyof React.JSX.IntrinsicElements,
  props: Record<string, unknown> & { className?: string; children?: ReactNode },
) {
  if (render && isValidElement(render)) {
    const own = render.props as { className?: string; children?: ReactNode };
    return cloneElement(render, {
      ...props,
      ...own,
      className: cn(props.className, own.className),
      children: own.children ?? props.children,
    });
  }
  const Tag = Default as React.ElementType;
  return <Tag {...props} />;
}

/**
 * The interface cues Sound plays (see sound.tsx). Controls name theirs with
 * data-sound="…"; the SoundProvider listens for presses and plays them when sound is on.
 */
export type SoundCue =
  | "tap"
  | "select"
  | "destructive"
  | "toggleOn"
  | "toggleOff"
  | "open"
  | "close"
  | "swoosh"
  | "tick"
  | "sliderTick"
  | "key"
  | "success"
  | "error"
  | "warning"
  | "copy"
  | "notification"
  | "chirp"
  | "command"
  | "blocked";

/** Copy text and report whether it worked (the clipboard can be blocked). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Human file sizes the way Kobra prints them: 207 B, 86 KB, 1.8 MB. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let n = bytes / 1024;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n >= 10 || Number.isInteger(n) ? Math.round(n) : n.toFixed(1)} ${units[i]}`;
}

/** Initials for avatar fallbacks: "Maya Chen" → "MC". */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
