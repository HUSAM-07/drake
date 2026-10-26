// Slider (Kobra): a value picked along a range, with a liquid handle. Radix Slider does the input
// work (pointer, touch, arrows, PageUp/PageDown, Home/End, form value); the fill and the knobs are
// drawn in one SVG layer. With `animated` on, that layer runs through a goo filter (blur, then a
// hard alpha threshold) so the knob you are dragging swells and melts into the filled track, and two
// knobs that meet run together like drops. A value bubble rides above the active knob while you
// drag or step with the keyboard. Four types: single, range (2 knobs), multiple (3 knobs) and
// stepped (steps of 10 with tick marks). Off or under reduced motion: crisp knobs, no swelling.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Slider as SliderPrimitive } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { cn, DUR, EASE, liquidSpring, useControllableState, useReducedMotion } from "./_shared";

export type SliderType = "single" | "range" | "multiple" | "stepped";

const DEFAULTS: Record<SliderType, { value: number[]; step: number; labels: string[] }> = {
  single: { value: [40], step: 1, labels: ["Value"] },
  range: { value: [25, 70], step: 1, labels: ["Minimum", "Maximum"] },
  multiple: { value: [15, 45, 80], step: 1, labels: ["Low", "Middle", "High"] },
  stepped: { value: [40], step: 10, labels: ["Value"] },
};

const KNOB = 18; // the knob's resting diameter, which Radix also uses to keep it inside the track
const SWELL = 26; // its diameter while dragged
const TRACK = 6;
const HEIGHT = 28;

export interface SliderProps
  extends Omit<ComponentPropsWithoutRef<typeof SliderPrimitive.Root>, "value" | "defaultValue" | "onValueChange" | "orientation"> {
  value?: number[];
  defaultValue?: number[];
  onValueChange?: (value: number[]) => void;
  type?: SliderType;
  animated?: boolean;
  /** Accessible names for the knobs, in order. */
  thumbLabels?: string[];
  /** What the bubble shows. */
  formatValue?: (value: number) => ReactNode;
  /** Show the tick marks (on by default for the stepped type). */
  ticks?: boolean;
}

export function Slider({
  value,
  defaultValue,
  onValueChange,
  type = "single",
  animated = true,
  min = 0,
  max = 100,
  step,
  disabled,
  thumbLabels,
  formatValue = (v) => v,
  ticks,
  className,
  onPointerDown,
  ...props
}: SliderProps) {
  const preset = DEFAULTS[type];
  const [values, setValues] = useControllableState<number[]>({ value, defaultValue: defaultValue ?? preset.value, onChange: onValueChange });
  const reduced = useReducedMotion();
  const liquid = animated && !reduced;
  const filterId = `goo-${useId().replace(/:/g, "")}`;
  const rootRef = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  const stepSize = step ?? preset.step;
  const showTicks = ticks ?? type === "stepped";

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const up = () => setDragging(false);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [dragging]);

  const pct = (v: number) => (max === min ? 0 : (v - min) / (max - min));
  // Same in-bounds rule as Radix: the knob's centre runs from KNOB/2 to width - KNOB/2.
  const cx = (v: number) => KNOB / 2 + pct(v) * Math.max(0, width - KNOB);
  const centres = values.map(cx);
  const fillFrom = values.length === 1 ? 0 : Math.min(...centres);
  const fillTo = values.length === 1 ? centres[0]! : Math.max(...centres);
  const cy = HEIGHT / 2;
  const bubbleIndex = (dragging || keyboard) && !disabled ? active : null;
  const tickValues = showTicks ? Array.from({ length: Math.floor((max - min) / stepSize) + 1 }, (_, i) => min + i * stepSize) : [];

  return (
    <SliderPrimitive.Root
      ref={rootRef}
      data-slot="slider"
      data-type={type}
      data-animated={liquid}
      data-dragging={dragging || undefined}
      value={values}
      onValueChange={(next) => {
        const changed = next.findIndex((v, i) => v !== values[i]);
        if (changed >= 0) setActive(changed);
        setValues(next);
      }}
      min={min}
      max={max}
      step={stepSize}
      minStepsBetweenThumbs={0}
      disabled={disabled}
      onPointerDown={(e) => {
        onPointerDown?.(e);
        if (disabled) return;
        const rect = rootRef.current!.getBoundingClientRect();
        const x = e.clientX - rect.left;
        let best = 0;
        centres.forEach((c, i) => Math.abs(c - x) < Math.abs(centres[best]! - x) && (best = i));
        setActive(best);
        setKeyboard(false);
        setDragging(true);
      }}
      className={cn(
        "relative flex w-full touch-none items-center select-none data-disabled:cursor-not-allowed data-disabled:opacity-45",
        showTicks && "mb-4",
        className,
      )}
      style={{ height: HEIGHT }}
      {...props}
    >
      <SliderPrimitive.Track data-slot="slider-track" className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-foreground/12" />

      {/* The fill and knobs, one shape so the goo filter can melt them together. */}
      <svg aria-hidden className="pointer-events-none absolute inset-0 overflow-visible" width="100%" height={HEIGHT}>
        {liquid && (
          <defs>
            <filter id={filterId} filterUnits="userSpaceOnUse" x={-30} y={-30} width={width + 60} height={HEIGHT + 60} colorInterpolationFilters="sRGB">
              <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="blur" />
              <feColorMatrix in="blur" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" result="goo" />
              <feComposite in="SourceGraphic" in2="goo" operator="atop" />
            </filter>
          </defs>
        )}
        <g filter={liquid ? `url(#${filterId})` : undefined} className="fill-primary">
          {width > 0 && fillTo - fillFrom > 0 && (
            <rect x={fillFrom} y={cy - TRACK / 2} width={fillTo - fillFrom} height={TRACK} rx={values.length === 1 ? TRACK / 2 : 0} />
          )}
          {width > 0 &&
            centres.map((c, i) => (
              <motion.circle
                key={i}
                cx={c}
                cy={cy}
                initial={false}
                animate={{ r: liquid && dragging && active === i ? SWELL / 2 : KNOB / 2 }}
                transition={liquid ? liquidSpring : { duration: 0 }}
              />
            ))}
        </g>
      </svg>

      {tickValues.length > 0 && width > 0 && (
        <span aria-hidden data-slot="slider-ticks" className="pointer-events-none absolute inset-x-0 top-full">
          {tickValues.map((t) => {
            const on = values.length === 1 ? t <= values[0]! : t >= Math.min(...values) && t <= Math.max(...values);
            return (
              <span
                key={t}
                className={cn("absolute top-0.5 h-1.5 w-px -translate-x-1/2 rounded-full transition-colors", on ? "bg-foreground" : "bg-strong")}
                style={{ left: cx(t) }}
              />
            );
          })}
        </span>
      )}

      {values.map((v, i) => (
        <SliderPrimitive.Thumb
          key={i}
          data-slot="slider-thumb"
          data-sound="sliderTick"
          aria-label={thumbLabels?.[i] ?? preset.labels[i] ?? `Value ${i + 1}`}
          onKeyDown={() => {
            setActive(i);
            setKeyboard(true);
          }}
          onFocus={() => setActive(i)}
          onBlur={() => setKeyboard(false)}
          className="relative block rounded-full outline-none after:absolute after:-inset-2 focus-visible:ring-3 focus-visible:ring-ring/25 data-disabled:pointer-events-none"
          style={{ width: KNOB, height: KNOB }}
        >
          <AnimatePresence>
            {bubbleIndex === i && (
              <motion.span
                data-slot="slider-bubble"
                aria-hidden
                className="pointer-events-none absolute bottom-full left-1/2 mb-3 -translate-x-1/2 rounded-md bg-primary px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap text-primary-foreground tabular-nums shadow-flyout"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.9 }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.9 }}
                transition={{ duration: DUR.fast, ease: EASE }}
              >
                {formatValue(v)}
              </motion.span>
            )}
          </AnimatePresence>
        </SliderPrimitive.Thumb>
      ))}
    </SliderPrimitive.Root>
  );
}
