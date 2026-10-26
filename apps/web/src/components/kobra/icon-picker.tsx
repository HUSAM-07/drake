// Icon Picker (Kobra): an icon and its colour, picked together. A large circle previews the icon
// in white on the chosen colour; the round button on its edge opens a searchable grid of icons;
// beside it (below, when narrow) sits a 5 × 4 grid of colour swatches, the chosen one wearing an
// outer ring that glides between them. `mark` adds your own mark as the first icon; `action`
// replaces the corner button's dots. Three parts: IconPicker (draws the other two unless given
// children), IconPickerPreview and IconPickerSwatches.
//
// Colour data, not UI chrome: ICON_COLORS are HSL number tuples turned into hex at runtime
// (helpers in color-picker.tsx), and the white of the icon is computed the same way, since it
// sits on a user-chosen colour and must stay white in both themes. The rest uses tokens.
import {
  createContext,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import {
  Airplane,
  Anchor,
  Atom,
  Bell,
  BookOpen,
  Bot,
  Brain,
  Briefcase,
  Bug,
  Camera,
  Cat,
  Cloud,
  Code,
  Coffee,
  Crown,
  Cube,
  Database,
  Diamond,
  Feather,
  Fire,
  Flag,
  GameController,
  Gift,
  Globe,
  Heart,
  House,
  Leaf,
  Lightbulb,
  Lightning,
  MagicWand,
  MapPin,
  Megaphone,
  Moon,
  MoreHorizontal,
  Mountains,
  MusicNote,
  Package,
  Palette,
  Planet,
  Plant,
  Rocket,
  Search,
  Smiley,
  Snowflake,
  Sparkle,
  Star,
  Sun,
  Target,
  Terminal,
  Timer,
  Trophy,
  Waves,
  type IconProps,
} from "@/components/icons-kobra";
import { cn, DUR, EASE, morphSpring, useControllableState, useReducedMotion } from "./_shared";
import { hslToHex, normalizeHex, type Hsl } from "./color-picker";

export interface IconPickerIcon {
  value: string;
  label: string;
  icon: ComponentType<IconProps>;
}

export interface IconPickerSwatch {
  name: string;
  /** HSL numbers, or a hex string. */
  color: Hsl | string;
}

/** Twenty swatches, as HSL numbers (converted at runtime). */
export const ICON_COLORS: IconPickerSwatch[] = [
  { name: "Rose", color: [352, 78, 60] },
  { name: "Pink", color: [330, 76, 60] },
  { name: "Magenta", color: [295, 72, 58] },
  { name: "Purple", color: [265, 80, 64] },
  { name: "Indigo", color: [245, 78, 60] },
  { name: "Blue", color: [217, 88, 60] },
  { name: "Sky", color: [205, 90, 66] },
  { name: "Cyan", color: [195, 72, 50] },
  { name: "Teal", color: [187, 48, 54] },
  { name: "Green", color: [152, 45, 50] },
  { name: "Grass", color: [125, 50, 52] },
  { name: "Lime", color: [88, 62, 46] },
  { name: "Gold", color: [42, 78, 56] },
  { name: "Orange", color: [32, 86, 58] },
  { name: "Tangerine", color: [18, 82, 55] },
  { name: "Red", color: [2, 78, 58] },
  { name: "Khaki", color: [48, 50, 58] },
  { name: "Copper", color: [30, 48, 54] },
  { name: "Navy", color: [218, 70, 26] },
  { name: "Black", color: [0, 0, 12] },
];

const ic = (value: string, label: string, icon: ComponentType<IconProps>): IconPickerIcon => ({ value, label, icon });
export const DEFAULT_PICKER_ICONS: IconPickerIcon[] = [
  ic("star", "Star", Star),
  ic("heart", "Heart", Heart),
  ic("lightning", "Lightning", Lightning),
  ic("fire", "Fire", Fire),
  ic("crown", "Crown", Crown),
  ic("rocket", "Rocket", Rocket),
  ic("leaf", "Leaf", Leaf),
  ic("plant", "Plant", Plant),
  ic("mountains", "Mountains", Mountains),
  ic("waves", "Waves", Waves),
  ic("snowflake", "Snowflake", Snowflake),
  ic("planet", "Planet", Planet),
  ic("sun", "Sun", Sun),
  ic("moon", "Moon", Moon),
  ic("cloud", "Cloud", Cloud),
  ic("coffee", "Coffee", Coffee),
  ic("gift", "Gift", Gift),
  ic("trophy", "Trophy", Trophy),
  ic("flag", "Flag", Flag),
  ic("bell", "Bell", Bell),
  ic("book", "Book", BookOpen),
  ic("briefcase", "Briefcase", Briefcase),
  ic("cube", "Cube", Cube),
  ic("diamond", "Diamond", Diamond),
  ic("feather", "Feather", Feather),
  ic("globe", "Globe", Globe),
  ic("house", "House", House),
  ic("lightbulb", "Lightbulb", Lightbulb),
  ic("magic-wand", "Magic wand", MagicWand),
  ic("megaphone", "Megaphone", Megaphone),
  ic("palette", "Palette", Palette),
  ic("sparkle", "Sparkle", Sparkle),
  ic("target", "Target", Target),
  ic("terminal", "Terminal", Terminal),
  ic("bot", "Bot", Bot),
  ic("brain", "Brain", Brain),
  ic("database", "Database", Database),
  ic("code", "Code", Code),
  ic("bug", "Bug", Bug),
  ic("camera", "Camera", Camera),
  ic("airplane", "Airplane", Airplane),
  ic("map-pin", "Map pin", MapPin),
  ic("smiley", "Smiley", Smiley),
  ic("atom", "Atom", Atom),
  ic("package", "Package", Package),
  ic("timer", "Timer", Timer),
  ic("cat", "Cat", Cat),
  ic("music", "Music", MusicNote),
  ic("anchor", "Anchor", Anchor),
  ic("game", "Game controller", GameController),
];

/** The value the `mark` takes in the icon list. */
export const ICON_PICKER_MARK = "mark";

const WHITE = hslToHex([0, 0, 100]);
const swatchHex = (s: IconPickerSwatch) => (typeof s.color === "string" ? (normalizeHex(s.color) ?? s.color) : hslToHex(s.color));

interface IconPickerContextValue {
  icons: IconPickerIcon[];
  colors: IconPickerSwatch[];
  mark?: ReactNode;
  action?: ReactNode;
  iconValue: string;
  setIcon: (v: string) => void;
  color: string;
  setColor: (hex: string) => void;
}
const IconPickerContext = createContext<IconPickerContextValue | null>(null);
function usePicker() {
  const ctx = useContext(IconPickerContext);
  if (!ctx) throw new Error("IconPicker parts must sit inside <IconPicker>");
  return ctx;
}

export interface IconPickerProps extends Omit<HTMLAttributes<HTMLDivElement>, "defaultValue" | "onChange"> {
  /** Your own mark, offered as the first icon and shown by default. */
  mark?: ReactNode;
  icons?: IconPickerIcon[];
  iconValue?: string;
  defaultIconValue?: string;
  onIconChange?: (value: string) => void;
  /** Replaces the dots on the corner button that opens the icon grid. */
  action?: ReactNode;
  /** The colour, as hex. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  colors?: IconPickerSwatch[];
}

export function IconPicker({
  mark,
  icons = DEFAULT_PICKER_ICONS,
  iconValue,
  defaultIconValue,
  onIconChange,
  action,
  value,
  defaultValue,
  onValueChange,
  colors = ICON_COLORS,
  className,
  children,
  ...props
}: IconPickerProps) {
  const [icon, setIcon] = useControllableState({
    value: iconValue,
    defaultValue: defaultIconValue ?? (mark ? ICON_PICKER_MARK : (icons[0]?.value ?? "")),
    onChange: onIconChange,
  });
  const fallbackColor = colors[Math.min(17, colors.length - 1)];
  const [color, setColor] = useControllableState({
    value: value === undefined ? undefined : (normalizeHex(value) ?? value),
    defaultValue: defaultValue ? (normalizeHex(defaultValue) ?? defaultValue) : fallbackColor ? swatchHex(fallbackColor) : WHITE,
    onChange: onValueChange,
  });
  const ctx = useMemo(() => ({ icons, colors, mark, action, iconValue: icon, setIcon, color, setColor }), [icons, colors, mark, action, icon, setIcon, color, setColor]);
  return (
    <IconPickerContext.Provider value={ctx}>
      <div data-slot="icon-picker" className={cn("@container w-full", className)} {...props}>
        {children ?? (
          <div className="flex flex-col items-center justify-center gap-8 @min-[34rem]:flex-row @min-[34rem]:gap-14">
            <IconPickerPreview />
            <IconPickerSwatches />
          </div>
        )}
      </div>
    </IconPickerContext.Provider>
  );
}

export function IconPickerPreview({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const { icons, mark, action, iconValue, setIcon, color, colors } = usePicker();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const current = icons.find((i) => i.value === iconValue);
  const Glyph = current?.icon;
  const colorName = colors.find((c) => swatchHex(c) === color)?.name ?? color.toUpperCase();
  const label = iconValue === ICON_PICKER_MARK && mark ? "Mark" : (current?.label ?? "No icon");
  return (
    <div data-slot="icon-picker-preview" className={cn("relative size-40 shrink-0 @min-[34rem]:size-52", className)} {...props}>
      <div
        aria-hidden="true"
        className="relative size-full overflow-hidden rounded-full transition-[background-color] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ backgroundColor: color }}
      >
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={iconValue}
            data-slot="icon-picker-mark"
            className="absolute inset-0 grid place-items-center *:size-[52%]"
            style={{ color: WHITE }}
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6, filter: "blur(6px)" }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1, filter: "blur(0px)" }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.2, filter: "blur(6px)" }}
            transition={{ duration: DUR.base, ease: EASE }}
          >
            {iconValue === ICON_PICKER_MARK && mark ? mark : Glyph ? <Glyph weight="fill" /> : null}
          </motion.span>
        </AnimatePresence>
      </div>
      <span className="sr-only" aria-live="polite">
        {label} on {colorName}
      </span>
      <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
        <PopoverPrimitive.Trigger
          data-slot="icon-picker-trigger"
          aria-label={`Change icon (now ${label})`}
          data-sound="open"
          className="absolute top-[85.36%] left-[85.36%] grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-popover text-foreground shadow-flyout transition-[scale] duration-150 outline-none hover:scale-105 focus-visible:ring-3 focus-visible:ring-ring/40 active:scale-95 @min-[34rem]:size-13 motion-reduce:hover:scale-100 motion-reduce:active:scale-100"
        >
          {action ?? <MoreHorizontal weight="bold" className="size-5" />}
        </PopoverPrimitive.Trigger>
        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Content side="bottom" align="center" sideOffset={8} collisionPadding={12} className="z-50 outline-none">
            <motion.div
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.97 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: DUR.fast, ease: EASE }}
              className="w-[min(18rem,calc(100vw-24px))] rounded-xl bg-popover p-2 text-popover-foreground shadow-flyout"
            >
              <IconGrid
                onPick={(v) => {
                  setIcon(v);
                  setOpen(false);
                }}
              />
            </motion.div>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>
    </div>
  );
}

const GRID_COLS = 6;

function IconGrid({ onPick }: { onPick: (value: string) => void }) {
  const { icons, mark, iconValue } = usePicker();
  const [query, setQuery] = useState("");
  const grid = useRef<HTMLDivElement>(null);
  const listId = useId();
  const all = useMemo(() => {
    const list: { value: string; label: string; node: ReactNode }[] = icons.map((i) => ({ value: i.value, label: i.label, node: <i.icon className="size-5" /> }));
    if (mark) list.unshift({ value: ICON_PICKER_MARK, label: "Mark", node: <span className="grid size-5 place-items-center *:size-full">{mark}</span> });
    return list;
  }, [icons, mark]);
  const q = query.trim().toLowerCase();
  const shown = q ? all.filter((i) => i.label.toLowerCase().includes(q) || i.value.includes(q)) : all;
  const activeIndex = Math.max(0, shown.findIndex((i) => i.value === iconValue));

  const focusAt = (i: number) => grid.current?.querySelectorAll<HTMLButtonElement>('[role="option"]')[i]?.focus();
  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(grid.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []);
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const n = buttons.length;
    const next =
      e.key === "ArrowRight"
        ? i + 1
        : e.key === "ArrowLeft"
          ? i - 1
          : e.key === "ArrowDown"
            ? i + GRID_COLS
            : e.key === "ArrowUp"
              ? i - GRID_COLS
              : e.key === "Home"
                ? 0
                : e.key === "End"
                  ? n - 1
                  : null;
    if (next === null) return;
    e.preventDefault();
    if (next < 0 && e.key === "ArrowUp") {
      grid.current?.parentElement?.querySelector("input")?.focus();
      return;
    }
    focusAt(Math.min(n - 1, Math.max(0, next)));
  };

  return (
    <div className="flex flex-col gap-2">
      <label className="flex h-9 items-center gap-2 rounded-lg bg-muted px-2.5 focus-within:ring-3 focus-within:ring-ring/20">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <span className="sr-only">Search icons</span>
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && shown.length) {
              e.preventDefault();
              focusAt(0);
            } else if (e.key === "Enter" && shown.length) {
              e.preventDefault();
              onPick(shown[0]!.value);
            }
          }}
          placeholder="Search icons"
          aria-controls={listId}
          className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-tertiary"
        />
      </label>
      {shown.length ? (
        <div
          ref={grid}
          id={listId}
          role="listbox"
          aria-label="Icons"
          onKeyDown={onGridKey}
          className="grid max-h-56 grid-cols-6 gap-1 overflow-y-auto overscroll-contain p-0.5"
        >
          {shown.map((item, i) => {
            const selected = item.value === iconValue;
            return (
              <button
                key={item.value}
                type="button"
                role="option"
                aria-selected={selected}
                aria-label={item.label}
                title={item.label}
                tabIndex={i === activeIndex ? 0 : -1}
                data-sound="select"
                onClick={() => onPick(item.value)}
                className={cn(
                  "grid aspect-square place-items-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30",
                  selected && "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground",
                )}
              >
                {item.node}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="px-2 py-6 text-center text-[13px] text-muted-foreground" role="status">
          No icons match “{query.trim()}”.
        </p>
      )}
    </div>
  );
}

export function IconPickerSwatches({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const { colors, color, setColor } = usePicker();
  const reduced = useReducedMotion();
  const ringId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = colors.findIndex((c) => swatchHex(c) === color);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = refs.current.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const n = colors.length;
    const cols = 5;
    const next =
      e.key === "ArrowRight"
        ? (i + 1) % n
        : e.key === "ArrowLeft"
          ? (i - 1 + n) % n
          : e.key === "ArrowDown"
            ? Math.min(n - 1, i + cols)
            : e.key === "ArrowUp"
              ? Math.max(0, i - cols)
              : e.key === "Home"
                ? 0
                : e.key === "End"
                  ? n - 1
                  : null;
    if (next === null) return;
    e.preventDefault();
    refs.current[next]?.focus();
    setColor(swatchHex(colors[next]!));
  };
  return (
    <div
      role="radiogroup"
      aria-label="Icon colour"
      data-slot="icon-picker-swatches"
      onKeyDown={onKey}
      className={cn("grid grid-cols-5 gap-2.5 @min-[34rem]:gap-3.5", className)}
      {...props}
    >
      {colors.map((c, i) => {
        const hex = swatchHex(c);
        const checked = hex === color;
        return (
          <button
            key={c.name}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={c.name}
            title={c.name}
            tabIndex={checked || (index < 0 && i === 0) ? 0 : -1}
            data-slot="icon-picker-swatch"
            data-sound="select"
            onClick={() => setColor(hex)}
            className="group/swatch relative grid size-10 place-items-center rounded-full outline-none @min-[34rem]:size-12"
          >
            {checked && (
              <motion.span
                layoutId={`icon-picker-ring-${ringId}`}
                aria-hidden="true"
                className="absolute -inset-[5px] rounded-full border-[2.5px]"
                style={{ borderColor: hex }}
                transition={reduced ? { duration: 0 } : morphSpring}
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                "size-full rounded-full ring-1 ring-border-faint ring-inset transition-[scale] duration-150 group-hover/swatch:scale-105 group-focus-visible/swatch:ring-3 group-focus-visible/swatch:ring-ring/50 motion-reduce:group-hover/swatch:scale-100",
                checked && "scale-[0.82] group-hover/swatch:scale-[0.82]",
              )}
              style={{ background: hex }}
            />
          </button>
        );
      })}
    </div>
  );
}
