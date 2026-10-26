// Color Picker (Kobra): a gradient and solid picker. `mode="gradient"` shows a live preview of
// the gradient with two draggable handles for its direction, a type select (Mesh, Linear, Radial,
// Conic, Diamond), a reverse button, a stops bar (click to add a stop, drag one along to move
// it, drag it well off the bar to remove it) and a Stops list with position %, a swatch that opens
// a solid picker, a hex field and opacity % per stop. `mode="solid"` is a saturation/brightness
// area, hue and alpha sliders, a hex field, opacity, and an eyedropper where the browser has one.
// Every handle takes the keyboard: arrows move it (Shift for bigger steps), Delete removes a stop.
//
// Colour data, not UI chrome: the colours a person picks, the defaults and the gradients drawn
// from them are numbers (RGB / HSL / HSV tuples) turned into CSS strings at runtime by the small
// helpers below, which the other colour components (palette, icon picker) share. Everything around
// them (cards, fields, rings) uses the semantic tokens.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { ArrowsLeftRight, ChevronDown, Eyedropper, Minus, Plus } from "@/components/icons-kobra";
import { cn, DUR, EASE, useControllableState, useReducedMotion } from "./_shared";

/* ------------------------------------------------------------------ colour helpers */

export type Rgb = readonly [number, number, number];
/** Hue 0–360, saturation 0–100, lightness 0–100. */
export type Hsl = readonly [number, number, number];
/** Hue 0–360, saturation 0–100, value 0–100. */
export type Hsv = readonly [number, number, number];

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));

export function hslToRgb([h, s, l]: Hsl): Rgb {
  const sat = s / 100;
  const lig = l / 100;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return (lig - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  };
  return [f(0), f(8), f(4)];
}

export function rgbToHex(rgb: Rgb): string {
  return "#" + rgb.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("");
}

export const hslToHex = (hsl: Hsl) => rgbToHex(hslToRgb(hsl));

/** "#abc", "abc", "#aabbcc" or "aabbcc" → RGB, or null when it isn't a hex colour. */
export function parseHex(input: string): Rgb | null {
  let s = input.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split("").map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/i.test(s)) return null;
  const n = parseInt(s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** A hex colour in its canonical lower-case six-digit form, or null. */
export function normalizeHex(input: string): string | null {
  const rgb = parseHex(input);
  return rgb ? rgbToHex(rgb) : null;
}

/** A CSS colour from RGB and an alpha 0–1. */
export function rgbCss([r, g, b]: Rgb, alpha = 1): string {
  return `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)} / ${+alpha.toFixed(3)})`;
}

/** A CSS colour from a hex value and an opacity 0–100. */
export function hexCss(hex: string, opacity = 100): string {
  return rgbCss(parseHex(hex) ?? BLACK, opacity / 100);
}

export function rgbToHsv([r, g, b]: Rgb): Hsv {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const d = max - Math.min(rn, gn, bn);
  let h = 0;
  if (d) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max ? (d / max) * 100 : 0, max * 100];
}

export function hsvToRgb([h, s, v]: Hsv): Rgb {
  const sat = s / 100;
  const val = v / 100;
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return (val - val * sat * Math.max(0, Math.min(k, 4 - k, 1))) * 255;
  };
  return [f(5), f(3), f(1)];
}

export function mixHex(a: string, b: string, t: number): string {
  const ca = parseHex(a) ?? BLACK;
  const cb = parseHex(b) ?? BLACK;
  return rgbToHex([ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t]);
}

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];

/** The transparency checkerboard, drawn from the ink tones. */
export const CHECKER: CSSProperties = {
  backgroundImage: "repeating-conic-gradient(var(--muted) 0 25%, var(--background) 0 50%)",
  backgroundSize: "8px 8px",
};

/* ------------------------------------------------------------------ gradient model */

export type GradientType = "mesh" | "linear" | "radial" | "conic" | "diamond";
export const GRADIENT_TYPES: { value: GradientType; label: string }[] = [
  { value: "mesh", label: "Mesh" },
  { value: "linear", label: "Linear" },
  { value: "radial", label: "Radial" },
  { value: "conic", label: "Conic" },
  { value: "diamond", label: "Diamond" },
];

export interface GradientStop {
  id: string;
  /** 0–100 along the line between the two handles. */
  position: number;
  /** Hex. */
  color: string;
  /** 0–100. */
  opacity: number;
}
/** A point in the preview, 0–1 across and down. */
export interface GradientPoint {
  x: number;
  y: number;
}
export interface GradientValue {
  type: GradientType;
  stops: GradientStop[];
  start: GradientPoint;
  end: GradientPoint;
}
export interface SolidColor {
  /** Hex. */
  color: string;
  /** 0–100. */
  opacity: number;
}
export interface ColorPickerValue {
  gradient: GradientValue;
  solid: SolidColor;
}

export const DEFAULT_COLOR_PICKER_VALUE: ColorPickerValue = {
  gradient: {
    type: "mesh",
    stops: [
      { id: "stop-sky", position: 10, color: hslToHex([199, 95, 74]), opacity: 100 },
      { id: "stop-teal", position: 56, color: hslToHex([173, 66, 50]), opacity: 100 },
      { id: "stop-deep", position: 92, color: hslToHex([192, 82, 31]), opacity: 100 },
    ],
    start: { x: 0.25, y: 0.2 },
    end: { x: 0.75, y: 0.82 },
  },
  solid: { color: hslToHex([173, 66, 50]), opacity: 100 },
};

let stopSeq = 0;
const newStopId = () => `stop-${++stopSeq}`;
const byPosition = (a: GradientStop, b: GradientStop) => a.position - b.position;

/** The colour and opacity a gradient has at a position, for inserting a stop there. */
export function sampleGradient(stops: GradientStop[], p: number): { color: string; opacity: number } {
  const s = [...stops].sort(byPosition);
  if (!s.length) return { color: rgbToHex(BLACK), opacity: 100 };
  if (p <= s[0]!.position) return s[0]!;
  const last = s[s.length - 1]!;
  if (p >= last.position) return last;
  for (let i = 0; i < s.length - 1; i++) {
    const a = s[i]!;
    const b = s[i + 1]!;
    if (p >= a.position && p <= b.position) {
      const t = (p - a.position) / (b.position - a.position || 1);
      return { color: mixHex(a.color, b.color, t), opacity: a.opacity + (b.opacity - a.opacity) * t };
    }
  }
  return last;
}

function stopList(stops: GradientStop[], map: (p: number) => number = (p) => p) {
  return [...stops]
    .sort(byPosition)
    .map((s) => `${hexCss(s.color, s.opacity)} ${+map(s.position).toFixed(2)}%`)
    .join(", ");
}

/**
 * The gradient as a CSS `background` value for a box of the given size: the handles are pixel
 * positions in that box, so the drawn gradient runs exactly between them.
 */
export function gradientToCss(g: GradientValue, box: { width: number; height: number } = { width: 320, height: 200 }): string {
  const w = Math.max(box.width, 1);
  const h = Math.max(box.height, 1);
  const ax = g.start.x * w;
  const ay = g.start.y * h;
  let dx = g.end.x * w - ax;
  let dy = g.end.y * h - ay;
  let len = Math.hypot(dx, dy);
  if (len < 1) {
    dx = 1;
    dy = 0;
    len = 1;
  }
  const ux = dx / len;
  const uy = dy / len;
  const angle = (Math.atan2(ux, -uy) * 180) / Math.PI;
  const sorted = [...g.stops].sort(byPosition);
  const lastColor = sorted.length ? hexCss(sorted[sorted.length - 1]!.color, sorted[sorted.length - 1]!.opacity) : "transparent";

  const linear = () => {
    // CSS draws a linear gradient along a line through the box centre whose length depends on
    // the angle; map each stop so 0% and 100% land on the two handles.
    const L = Math.abs(w * ux) + Math.abs(h * uy);
    const sx = w / 2 - (ux * L) / 2;
    const sy = h / 2 - (uy * L) / 2;
    const t = (px: number, py: number) => (((px - sx) * ux + (py - sy) * uy) / L) * 100;
    const ta = t(ax, ay);
    const tb = t(ax + dx, ay + dy);
    return `linear-gradient(${angle.toFixed(2)}deg, ${stopList(sorted, (p) => ta + ((tb - ta) * p) / 100)})`;
  };

  switch (g.type) {
    case "linear":
      return linear();
    case "radial":
      return `radial-gradient(circle ${len.toFixed(1)}px at ${ax.toFixed(1)}px ${ay.toFixed(1)}px, ${stopList(sorted)}) ${lastColor}`;
    case "conic":
      return `conic-gradient(from ${angle.toFixed(2)}deg at ${ax.toFixed(1)}px ${ay.toFixed(1)}px, ${stopList(sorted)})`;
    case "diamond": {
      // Four quadrant tiles around the start handle; "to <corner>" gradients in a square tile
      // give the straight diamond contours.
      const r = Math.round(len);
      const x = Math.round(ax);
      const y = Math.round(ay);
      const list = stopList(sorted);
      const tile = (dir: string, left: number, top: number) => `linear-gradient(to ${dir}, ${list}) ${left}px ${top}px / ${r}px ${r}px no-repeat`;
      return [tile("top left", x - r, y - r), tile("top right", x, y - r), tile("bottom left", x - r, y), tile("bottom right", x, y), lastColor].join(", ");
    }
    case "mesh":
    default: {
      // Soft blobs of each stop's colour placed along the line, nudged off it alternately, over
      // the linear gradient so nothing shows through between them.
      const nx = -uy;
      const ny = ux;
      const radius = Math.max(w, h) * 0.6;
      const blobs = sorted.map((s, i) => {
        const p = s.position / 100;
        const off = (i % 2 ? -1 : 1) * len * 0.22;
        const px = ax + dx * p + nx * off;
        const py = ay + dy * p + ny * off;
        const rgb = parseHex(s.color) ?? BLACK;
        return `radial-gradient(circle ${radius.toFixed(0)}px at ${px.toFixed(1)}px ${py.toFixed(1)}px, ${rgbCss(rgb, s.opacity / 100)}, ${rgbCss(rgb, 0)} 70%)`;
      });
      return [...blobs, linear()].join(", ");
    }
  }
}

/* ------------------------------------------------------------------ small parts */

const KEY_STEPS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Pointer handlers for an area: reports the pointer as 0–1 across and down while pressed. */
function dragProps(onPoint: (x: number, y: number, e: ReactPointerEvent<HTMLElement>) => void, rectOf?: () => HTMLElement | null) {
  const report = (e: ReactPointerEvent<HTMLElement>) => {
    const r = (rectOf?.() ?? e.currentTarget).getBoundingClientRect();
    onPoint(clamp((e.clientX - r.left) / (r.width || 1)), clamp((e.clientY - r.top) / (r.height || 1)), e);
  };
  return {
    onPointerDown(e: ReactPointerEvent<HTMLElement>) {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      report(e);
    },
    onPointerMove(e: ReactPointerEvent<HTMLElement>) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) report(e);
    },
  };
}

const fieldShell = "flex h-8 min-w-0 items-center rounded-lg bg-background k-raise focus-within:ring-3 focus-within:ring-ring/20";
const thumbClass =
  "absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-card ring-2 ring-background outline-none transition-[box-shadow,scale] duration-150 focus-visible:ring-4 focus-visible:ring-ring/60 active:scale-110 motion-reduce:active:scale-100";

/** A text field that keeps a draft while typing and commits on Enter or blur. */
function DraftField({
  value,
  onCommit,
  parse,
  label,
  className,
  inputClassName,
  suffix,
  onArrow,
  inputMode,
}: {
  value: string;
  onCommit: (v: string) => void;
  parse: (draft: string) => string | null;
  label: string;
  className?: string;
  inputClassName?: string;
  suffix?: string;
  onArrow?: (delta: number) => void;
  inputMode?: "numeric" | "text";
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && parse(draft) === null;
  const commit = () => {
    if (draft === null) return;
    const v = parse(draft);
    if (v !== null) onCommit(v);
    setDraft(null);
  };
  return (
    <label className={cn("flex min-w-0 items-center", className)}>
      <span className="sr-only">{label}</span>
      <input
        value={draft ?? value}
        inputMode={inputMode}
        aria-invalid={invalid || undefined}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") setDraft(null);
          else if (onArrow && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
            e.preventDefault();
            setDraft(null);
            onArrow((e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1));
          }
        }}
        className={cn("h-full w-full min-w-0 bg-transparent text-[13px] tabular-nums outline-none aria-invalid:text-destructive", inputClassName)}
      />
      {suffix && <span className="pe-2 text-xs text-tertiary">{suffix}</span>}
    </label>
  );
}

const parsePercent = (d: string) => {
  const n = Number(d.replace("%", "").trim());
  return d.trim() === "" || !Number.isFinite(n) ? null : String(Math.round(clamp(n, 0, 100)));
};

function PercentField({ value, onChange, label, className, bare }: { value: number; onChange: (v: number) => void; label: string; className?: string; bare?: boolean }) {
  return (
    <DraftField
      label={label}
      value={String(Math.round(value))}
      parse={parsePercent}
      onCommit={(v) => onChange(Number(v))}
      onArrow={(d) => onChange(clamp(Math.round(value) + d, 0, 100))}
      suffix="%"
      inputMode="numeric"
      className={cn(!bare && fieldShell, "shrink-0", className)}
      inputClassName="ps-2 pe-1 text-end"
    />
  );
}

function HexField({ value, onChange, className }: { value: string; onChange: (hex: string) => void; className?: string }) {
  return (
    <DraftField
      label="Hex colour"
      value={value.toUpperCase()}
      parse={(d) => normalizeHex(d)}
      onCommit={onChange}
      className={className}
      inputClassName="px-2 font-mono uppercase"
    />
  );
}

/** A one-dimensional slider track with a keyboard-driven thumb (hue, alpha). */
function ChannelSlider({
  value,
  max,
  onChange,
  label,
  background,
  thumbColor,
  valueText,
}: {
  value: number;
  max: number;
  onChange: (v: number) => void;
  label: string;
  background: string;
  thumbColor: string;
  valueText: string;
}) {
  const thumb = useRef<HTMLDivElement>(null);
  const drag = dragProps((x) => {
    onChange(x * max);
    thumb.current?.focus();
  });
  const onKeyDown = (e: KeyboardEvent) => {
    const step = (e.shiftKey ? 10 : 1) * (max / 100);
    const next =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? value + step
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? value - step
          : e.key === "PageUp"
            ? value + max / 10
            : e.key === "PageDown"
              ? value - max / 10
              : e.key === "Home"
                ? 0
                : e.key === "End"
                  ? max
                  : null;
    if (next === null) return;
    e.preventDefault();
    onChange(clamp(next, 0, max));
  };
  return (
    <div className="px-2">
      <div className="relative h-3 touch-none rounded-full" style={CHECKER} {...drag}>
        <div className="absolute inset-0 rounded-full ring-1 ring-border-faint ring-inset" style={{ background }} />
        <div
          ref={thumb}
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={Math.round(max)}
          aria-valuenow={Math.round(value)}
          aria-valuetext={valueText}
          data-sound="sliderTick"
          onKeyDown={onKeyDown}
          className={cn(thumbClass, "top-1/2")}
          style={{ left: `${(value / max) * 100}%`, background: thumbColor }}
        />
      </div>
    </div>
  );
}

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };
const getEyeDropper = () => (typeof window === "undefined" ? undefined : (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper);

/** The solid editor: saturation/brightness area, hue and alpha, hex, opacity, eyedropper. */
export function SolidColorPanel({ color, opacity, onChange, className }: SolidColor & { onChange: (next: SolidColor) => void; className?: string }) {
  const [hsv, setHsv] = useState<Hsv>(() => rgbToHsv(parseHex(color) ?? BLACK));
  // Keep our own HSV so the hue survives greys and black; resync when the hex changes elsewhere.
  useEffect(() => {
    if (rgbToHex(hsvToRgb(hsv)) !== normalizeHex(color)) setHsv(rgbToHsv(parseHex(color) ?? BLACK));
  }, [color]);
  const area = useRef<HTMLDivElement>(null);
  const areaThumb = useRef<HTMLDivElement>(null);
  const EyeDropper = getEyeDropper();
  const rgb = hsvToRgb(hsv);
  const setFromHsv = (next: Hsv) => {
    setHsv(next);
    onChange({ color: rgbToHex(hsvToRgb(next)), opacity });
  };
  const hueHex = rgbToHex(hsvToRgb([hsv[0], 100, 100]));
  const hueStops = Array.from({ length: 13 }, (_, i) => hslToHex([i * 30, 100, 50])).join(", ");
  const areaDrag = dragProps((x, y) => {
    setFromHsv([hsv[0], x * 100, (1 - y) * 100]);
    areaThumb.current?.focus();
  });
  return (
    <div data-slot="color-picker-solid" className={cn("flex flex-col gap-3", className)}>
      <div
        ref={area}
        className="relative h-36 touch-none rounded-lg"
        style={{ background: `linear-gradient(to top, ${rgbCss(BLACK)}, ${rgbCss(BLACK, 0)}), linear-gradient(to right, ${rgbCss(WHITE)}, ${hueHex})` }}
        {...areaDrag}
      >
        <div
          ref={areaThumb}
          role="slider"
          tabIndex={0}
          aria-label="Saturation and brightness"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(hsv[1])}
          aria-valuetext={`Saturation ${Math.round(hsv[1])}%, brightness ${Math.round(hsv[2])}%`}
          className={thumbClass}
          style={{ left: `${hsv[1]}%`, top: `${100 - hsv[2]}%`, background: rgbToHex(rgb) }}
          onKeyDown={(e) => {
            const d = KEY_STEPS[e.key];
            if (!d) return;
            e.preventDefault();
            const step = e.shiftKey ? 10 : 1;
            setFromHsv([hsv[0], clamp(hsv[1] + d[0] * step, 0, 100), clamp(hsv[2] - d[1] * step, 0, 100)]);
          }}
        />
      </div>
      <ChannelSlider
        label="Hue"
        value={hsv[0]}
        max={360}
        onChange={(h) => setFromHsv([h, hsv[1], hsv[2]])}
        background={`linear-gradient(to right, ${hueStops})`}
        thumbColor={hueHex}
        valueText={`${Math.round(hsv[0])} degrees`}
      />
      <ChannelSlider
        label="Opacity"
        value={opacity}
        max={100}
        onChange={(o) => onChange({ color: rgbToHex(rgb), opacity: Math.round(o) })}
        background={`linear-gradient(to right, ${rgbCss(rgb, 0)}, ${rgbCss(rgb)})`}
        thumbColor={rgbCss(rgb, Math.max(opacity / 100, 0.15))}
        valueText={`${Math.round(opacity)}%`}
      />
      <div className="flex items-center gap-1.5">
        {EyeDropper && (
          <button
            type="button"
            aria-label="Pick a colour from the screen"
            data-sound="tap"
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25"
            onClick={() => {
              new EyeDropper()
                .open()
                .then((r) => {
                  const hex = normalizeHex(r.sRGBHex);
                  if (hex) onChange({ color: hex, opacity });
                })
                .catch(() => {});
            }}
          >
            <Eyedropper className="size-4" />
          </button>
        )}
        <div className={cn(fieldShell, "flex-1")}>
          <span className="ms-2 size-4 shrink-0 overflow-hidden rounded-full" style={CHECKER}>
            <span className="block size-full" style={{ background: hexCss(color, opacity) }} />
          </span>
          <HexField value={color} onChange={(hex) => onChange({ color: hex, opacity })} className="flex-1" />
          <span className="h-4 w-px shrink-0 bg-border" />
          <PercentField bare label="Opacity" value={opacity} onChange={(o) => onChange({ color, opacity: o })} className="w-14" />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ gradient editor */

function PointHandle({
  point,
  color,
  label,
  container,
  onMove,
}: {
  point: GradientPoint;
  color: string;
  label: string;
  container: React.RefObject<HTMLDivElement | null>;
  onMove: (p: GradientPoint) => void;
}) {
  const drag = dragProps(
    (x, y) => onMove({ x, y }),
    () => container.current,
  );
  const x = Math.round(point.x * 100);
  const y = Math.round(point.y * 100);
  return (
    <button
      type="button"
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={x}
      aria-valuetext={`${x}% across, ${y}% down`}
      className={cn(thumbClass, "z-10 size-5 cursor-grab touch-none active:cursor-grabbing")}
      style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%`, background: color }}
      onPointerDown={(e) => {
        e.currentTarget.focus();
        drag.onPointerDown(e);
      }}
      onPointerMove={drag.onPointerMove}
      onKeyDown={(e) => {
        const d = KEY_STEPS[e.key];
        if (!d) return;
        e.preventDefault();
        const step = e.shiftKey ? 0.1 : 0.01;
        onMove({ x: clamp(point.x + d[0] * step), y: clamp(point.y + d[1] * step) });
      }}
    />
  );
}

function GradientEditor({ value, update }: { value: GradientValue; update: (fn: (g: GradientValue) => GradientValue) => void }) {
  const reduced = useReducedMotion();
  const preview = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 320, height: 200 });
  const [selected, setSelected] = useState<string | null>(value.stops[0]?.id ?? null);
  const [removing, setRemoving] = useState<{ id: string; dy: number } | null>(null);
  const handleRefs = useRef(new Map<string, HTMLButtonElement>());

  useLayoutEffect(() => {
    const el = preview.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sorted = [...value.stops].sort(byPosition);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const canRemove = value.stops.length > 2;

  const setStop = (id: string, patch: Partial<GradientStop>) => update((g) => ({ ...g, stops: g.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  const removeStop = (id: string) => {
    if (!canRemove) return;
    const rest = sorted.filter((s) => s.id !== id);
    update((g) => ({ ...g, stops: g.stops.filter((s) => s.id !== id) }));
    if (selected === id) {
      const next = rest[Math.max(0, sorted.findIndex((s) => s.id === id) - 1)];
      setSelected(next?.id ?? null);
      if (next) requestAnimationFrame(() => handleRefs.current.get(next.id)?.focus());
    }
  };
  const addStop = (position: number) => {
    const sample = sampleGradient(value.stops, position);
    const stop: GradientStop = { id: newStopId(), position: Math.round(position), color: sample.color, opacity: Math.round(sample.opacity) };
    update((g) => ({ ...g, stops: [...g.stops, stop] }));
    setSelected(stop.id);
  };
  const addInLargestGap = () => {
    let best = { at: 50, gap: -1 };
    const points = [0, ...sorted.map((s) => s.position), 100];
    for (let i = 0; i < points.length - 1; i++) {
      const gap = points[i + 1]! - points[i]!;
      if (gap > best.gap) best = { at: (points[i]! + points[i + 1]!) / 2, gap };
    }
    addStop(best.at);
  };

  const barPosition = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    return clamp((clientX - r.left) / (r.width || 1)) * 100;
  };

  return (
    <div data-slot="color-picker-gradient" className="flex flex-col gap-3">
      {/* Preview with the two direction handles. */}
      <div ref={preview} data-slot="color-picker-preview" className="relative aspect-[16/10] w-full">
        <div className="absolute inset-0 overflow-hidden rounded-xl" style={CHECKER}>
          <div className="absolute inset-0" style={{ background: gradientToCss(value, box) }} />
        </div>
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full overflow-visible">
          <line
            x1={`${value.start.x * 100}%`}
            y1={`${value.start.y * 100}%`}
            x2={`${value.end.x * 100}%`}
            y2={`${value.end.y * 100}%`}
            className="stroke-background"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            strokeLinecap="round"
          />
        </svg>
        {first && (
          <PointHandle point={value.start} color={hexCss(first.color, Math.max(first.opacity, 30))} label="Gradient start" container={preview} onMove={(start) => update((g) => ({ ...g, start }))} />
        )}
        {last && <PointHandle point={value.end} color={hexCss(last.color, Math.max(last.opacity, 30))} label="Gradient end" container={preview} onMove={(end) => update((g) => ({ ...g, end }))} />}
      </div>

      {/* Type and reverse. */}
      <div className="flex items-center justify-between gap-2">
        <div className="relative">
          <select
            aria-label="Gradient type"
            data-slot="color-picker-type"
            value={value.type}
            onChange={(e) => update((g) => ({ ...g, type: e.target.value as GradientType }))}
            className="h-8 w-32 appearance-none rounded-lg bg-background ps-2.5 pe-8 text-[13px] text-foreground k-raise outline-none focus-visible:ring-3 focus-visible:ring-ring/25"
          >
            {GRADIENT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute end-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        </div>
        <button
          type="button"
          aria-label="Reverse the gradient"
          data-sound="tap"
          onClick={() => update((g) => ({ ...g, stops: g.stops.map((s) => ({ ...s, position: 100 - s.position })) }))}
          className="grid size-8 place-items-center rounded-lg text-foreground transition-colors outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/25"
        >
          <ArrowsLeftRight className="size-4" />
        </button>
      </div>

      {/* Stops bar: click to add, drag to move, drag off to remove. */}
      <div
        className="relative cursor-copy touch-none px-2 py-1.5"
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.bar)) return;
          addStop(barPosition(e.clientX));
        }}
      >
        <div ref={bar} data-bar="true" className="relative h-3 rounded-full" style={CHECKER}>
          <div data-bar="true" className="absolute inset-0 rounded-full" style={{ background: `linear-gradient(to right, ${stopList(sorted)})` }} />
          {value.stops.map((s) => {
            const off = removing?.id === s.id ? removing.dy : 0;
            const away = canRemove && Math.abs(off) > 36;
            return (
              <button
                key={s.id}
                ref={(el) => {
                  if (el) handleRefs.current.set(s.id, el);
                  else handleRefs.current.delete(s.id);
                }}
                type="button"
                role="slider"
                aria-label={`Stop at ${Math.round(s.position)}%`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(s.position)}
                aria-valuetext={`${Math.round(s.position)}%, ${s.color.toUpperCase()}${canRemove ? ". Delete removes it" : ""}`}
                data-selected={selected === s.id || undefined}
                data-sound="sliderTick"
                className={cn(
                  thumbClass,
                  "top-1/2 cursor-grab active:cursor-grabbing data-selected:ring-foreground",
                  away && "opacity-40",
                )}
                style={{ left: `${s.position}%`, background: hexCss(s.color, Math.max(s.opacity, 30)), translate: `-50% calc(-50% + ${reduced ? 0 : off}px)` }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (e.button !== 0) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  e.currentTarget.focus();
                  setSelected(s.id);
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const r = bar.current!.getBoundingClientRect();
                  setRemoving({ id: s.id, dy: Math.max(-60, Math.min(60, e.clientY - (r.top + r.height / 2))) });
                  setStop(s.id, { position: Math.round(barPosition(e.clientX)) });
                }}
                onPointerUp={() => {
                  if (removing?.id === s.id && canRemove && Math.abs(removing.dy) > 36) removeStop(s.id);
                  setRemoving(null);
                }}
                onPointerCancel={() => setRemoving(null)}
                onFocus={() => setSelected(s.id)}
                onKeyDown={(e) => {
                  const step = e.shiftKey ? 10 : 1;
                  let next: number | null = null;
                  if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = s.position - step;
                  else if (e.key === "ArrowRight" || e.key === "ArrowUp") next = s.position + step;
                  else if (e.key === "Home") next = 0;
                  else if (e.key === "End") next = 100;
                  else if (e.key === "Delete" || e.key === "Backspace") {
                    e.preventDefault();
                    removeStop(s.id);
                    return;
                  }
                  if (next === null) return;
                  e.preventDefault();
                  setStop(s.id, { position: clamp(Math.round(next), 0, 100) });
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Stops list. */}
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium">Stops</span>
        <button
          type="button"
          aria-label="Add a stop"
          data-sound="tap"
          onClick={addInLargestGap}
          className="grid size-7 place-items-center rounded-lg text-foreground transition-colors outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/25"
        >
          <Plus className="size-4" />
        </button>
      </div>
      <ul data-slot="color-picker-stops" className="-mx-1 flex max-h-52 flex-col gap-1 overflow-y-auto px-1 py-0.5">
        <AnimatePresence initial={false}>
          {sorted.map((s) => (
            <motion.li
              key={s.id}
              layout={reduced ? false : "position"}
              initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: DUR.fast, ease: EASE }}
              data-selected={selected === s.id || undefined}
              onFocusCapture={() => setSelected(s.id)}
              className="flex items-center gap-1.5 rounded-lg"
            >
              <PercentField label="Position" value={s.position} onChange={(position) => setStop(s.id, { position })} className="w-14" />
              <div className={cn(fieldShell, "flex-1", selected === s.id && "k-raise-strong")}>
                <PopoverPrimitive.Root>
                  <PopoverPrimitive.Trigger
                    aria-label={`Edit colour ${s.color.toUpperCase()}`}
                    data-sound="open"
                    className="ms-1.5 grid size-6 shrink-0 place-items-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
                  >
                    <span className="size-4 overflow-hidden rounded-full" style={CHECKER}>
                      <span className="block size-full" style={{ background: hexCss(s.color, s.opacity) }} />
                    </span>
                  </PopoverPrimitive.Trigger>
                  <PopoverPrimitive.Portal>
                    <PopoverPrimitive.Content
                      side="bottom"
                      align="start"
                      sideOffset={6}
                      collisionPadding={12}
                      className="z-50 w-64 rounded-xl bg-popover p-3 text-popover-foreground shadow-flyout outline-none"
                    >
                      <SolidColorPanel color={s.color} opacity={s.opacity} onChange={(c) => setStop(s.id, c)} />
                    </PopoverPrimitive.Content>
                  </PopoverPrimitive.Portal>
                </PopoverPrimitive.Root>
                <HexField value={s.color} onChange={(color) => setStop(s.id, { color })} className="flex-1" />
                <span className="h-4 w-px shrink-0 bg-border" />
                <PercentField bare label="Opacity" value={s.opacity} onChange={(opacity) => setStop(s.id, { opacity })} className="w-14" />
              </div>
              <button
                type="button"
                aria-label={`Remove the stop at ${Math.round(s.position)}%`}
                data-sound="destructive"
                disabled={!canRemove}
                onClick={() => removeStop(s.id)}
                className="grid size-8 shrink-0 place-items-center rounded-lg text-foreground transition-colors outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/25 disabled:pointer-events-none disabled:opacity-35"
              >
                <Minus className="size-4" />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ root */

export interface ColorPickerProps extends Omit<HTMLAttributes<HTMLDivElement>, "defaultValue" | "onChange"> {
  /** Kobra's preview switch: a gradient editor or a single colour. */
  mode?: "gradient" | "solid";
  value?: ColorPickerValue;
  defaultValue?: ColorPickerValue;
  onValueChange?: (value: ColorPickerValue) => void;
  disabled?: boolean;
}

export function ColorPicker({ mode = "gradient", value, defaultValue = DEFAULT_COLOR_PICKER_VALUE, onValueChange, disabled, className, ...props }: ColorPickerProps) {
  const [current, setCurrent] = useControllableState({ value, defaultValue, onChange: onValueChange });
  return (
    <div
      data-slot="color-picker"
      data-mode={mode}
      aria-disabled={disabled || undefined}
      className={cn("w-full max-w-80 rounded-2xl bg-card p-3 k-raise", disabled && "pointer-events-none opacity-50 select-none", className)}
      {...(disabled ? { inert: true } : {})}
      {...props}
    >
      {mode === "gradient" ? (
        <GradientEditor value={current.gradient} update={(fn) => setCurrent((prev) => ({ ...prev, gradient: fn(prev.gradient) }))} />
      ) : (
        <SolidColorPanel {...current.solid} onChange={(solid) => setCurrent((prev) => ({ ...prev, solid }))} />
      )}
    </div>
  );
}
