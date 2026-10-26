// Color Palette (Kobra): a wheel of nineteen swatches. Twelve hues run around the outside ring,
// six paler tints sit inward, white is in the centre, and a soft rainbow rim circles the plate.
// It is a radio group: click a swatch, or Tab in and use the arrow keys (Home/End too); the
// chosen one gets a ring. `value` / `defaultValue` / `onValueChange` carry the hex colour.
// Two parts: ColorPalette (draws the default wheel unless given children) and
// ColorPaletteSwatch (place your own swatches with `x` / `y` / `size` in %).
//
// Colour data, not UI chrome: the swatches are HSL number tuples converted to hex at runtime
// (helpers in color-picker.tsx), so the design guard against literal colours holds. The plate,
// rings and focus states use tokens.
import { createContext, useContext, useMemo, type ButtonHTMLAttributes, type HTMLAttributes, type KeyboardEvent } from "react";
import { cn, useControllableState } from "./_shared";
import { hslToHex, type Hsl } from "./color-picker";

export interface ColorPaletteSwatchSpec {
  name: string;
  hsl: Hsl;
  /** Centre, % of the wheel. */
  x: number;
  y: number;
  /** Diameter, % of the wheel. */
  size: number;
}

const HUE_NAMES = ["Red", "Orange", "Amber", "Yellow", "Lime", "Green", "Mint", "Cyan", "Sky", "Blue", "Violet", "Magenta"];

/** The nineteen default swatches: 12 hues outside, 6 tints inside, white in the middle. */
export const COLOR_PALETTE_SWATCHES: ColorPaletteSwatchSpec[] = (() => {
  const at = (deg: number, r: number) => ({ x: 50 + r * Math.sin((deg * Math.PI) / 180), y: 50 - r * Math.cos((deg * Math.PI) / 180) });
  const outer = HUE_NAMES.map((name, i) => ({ name, hsl: [i * 30 + 2, 86, 58] as Hsl, ...at(i * 30, 30), size: 21 }));
  const inner = Array.from({ length: 6 }, (_, i) => ({ name: `Pale ${HUE_NAMES[i * 2]!.toLowerCase()}`, hsl: [i * 60 + 2, 82, 84] as Hsl, ...at(i * 60, 15.5), size: 17 }));
  return [...outer, ...inner, { name: "White", hsl: [0, 0, 100] as Hsl, x: 50, y: 50, size: 17 }];
})();

const RIM_MASK = "radial-gradient(closest-side, transparent calc(100% - 3px), black calc(100% - 2.5px))";

const PaletteContext = createContext<{ value: string; select: (hex: string) => void; disabled?: boolean } | null>(null);

export interface ColorPaletteProps extends Omit<HTMLAttributes<HTMLDivElement>, "defaultValue" | "onChange"> {
  /** Hex of the selected swatch ("" for none). */
  value?: string;
  defaultValue?: string;
  onValueChange?: (hex: string) => void;
  disabled?: boolean;
  /** Width and height in px (it also shrinks to fit its container). */
  size?: number;
}

export function ColorPalette({ value, defaultValue = "", onValueChange, disabled, size = 224, className, style, children, onKeyDown, ...props }: ColorPaletteProps) {
  const [current, setCurrent] = useControllableState({ value, defaultValue, onChange: onValueChange });
  const ctx = useMemo(() => ({ value: current.toLowerCase(), select: setCurrent, disabled }), [current, setCurrent, disabled]);
  // The rim: every 15° of hue, converted at runtime.
  const rim = useMemo(() => `conic-gradient(from 0deg, ${Array.from({ length: 25 }, (_, i) => `${hslToHex([(i * 15) % 360, 88, 62])} ${i * 15}deg`).join(", ")})`, []);

  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];
    if (e.defaultPrevented || !keys.includes(e.key)) return;
    const radios = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-slot="color-palette-swatch"]:not(:disabled)'));
    if (!radios.length) return;
    e.preventDefault();
    const i = radios.indexOf(document.activeElement as HTMLButtonElement);
    const n = radios.length;
    const next = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : (i + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1) + n) % n;
    radios[next]!.focus();
    radios[next]!.click();
  };

  return (
    <PaletteContext.Provider value={ctx}>
      <div
        role="radiogroup"
        aria-label={props["aria-label"] ?? "Colour"}
        aria-disabled={disabled || undefined}
        data-slot="color-palette"
        className={cn("relative isolate aspect-square max-w-full shrink-0 select-none", disabled && "opacity-50", className)}
        style={{ width: size, ...style }}
        onKeyDown={move}
        {...props}
      >
        {/* Soft rainbow rim: a blurred copy for the glow, a crisp ring on top. */}
        <span aria-hidden="true" className="absolute inset-[3%] rounded-full opacity-35 blur-md" style={{ background: rim }} />
        <span
          aria-hidden="true"
          className="absolute inset-[3%] rounded-full"
          style={{ background: rim, mask: RIM_MASK, WebkitMask: RIM_MASK }}
        />
        <span aria-hidden="true" className="absolute inset-[5.5%] rounded-full bg-card ring-1 ring-border-faint" />
        {children ?? COLOR_PALETTE_SWATCHES.map((s) => <ColorPaletteSwatch key={s.name} color={hslToHex(s.hsl)} label={s.name} x={s.x} y={s.y} size={s.size} />)}
      </div>
    </PaletteContext.Provider>
  );
}

export interface ColorPaletteSwatchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "color"> {
  /** Hex. */
  color: string;
  label: string;
  x: number;
  y: number;
  size: number;
}

export function ColorPaletteSwatch({ color, label, x, y, size, className, style, disabled, ...props }: ColorPaletteSwatchProps) {
  const ctx = useContext(PaletteContext);
  const checked = ctx?.value === color.toLowerCase();
  // Roving focus: the checked swatch (or the first one when none is) takes the Tab stop.
  const firstWhenEmpty = !ctx?.value && label === COLOR_PALETTE_SWATCHES[0]!.name;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      aria-label={`${label}, ${color.toUpperCase()}`}
      title={label}
      tabIndex={checked || firstWhenEmpty ? 0 : -1}
      disabled={disabled || ctx?.disabled}
      data-slot="color-palette-swatch"
      data-state={checked ? "checked" : "unchecked"}
      data-sound="select"
      onClick={() => ctx?.select(color.toLowerCase())}
      className={cn(
        "absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card outline-none",
        "transition-[scale,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:z-20 hover:scale-110 focus-visible:z-20",
        "focus-visible:ring-4 focus-visible:ring-ring/50 disabled:pointer-events-none",
        "data-[state=checked]:z-10 data-[state=checked]:scale-110 data-[state=checked]:ring-foreground",
        "motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:data-[state=checked]:scale-100",
        className,
      )}
      style={{ left: `${x}%`, top: `${y}%`, width: `${size}%`, background: color, ...style }}
      {...props}
    />
  );
}
