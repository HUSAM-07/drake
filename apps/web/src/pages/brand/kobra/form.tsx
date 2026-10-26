// Kobra demos for /brand: the form-controls group (checkbox through magnetic dropzone).
// See _demo.tsx for the helpers; every Kobra preview control is a small switch or select here.
import { useState, type ReactNode } from "react";
import { Segmented } from "@/components/ui";
import { Pencil } from "@/components/icons-kobra";
import { Checkbox, type CheckedState } from "@/components/kobra/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/kobra/radio-group";
import { Switch } from "@/components/kobra/switch";
import { Slider, type SliderType } from "@/components/kobra/slider";
import { NativeSelect, Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/kobra/select";
import {
  Combobox,
  ComboboxClear,
  ComboboxContent,
  ComboboxControl,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxSeparator,
  ComboboxStatus,
  ComboboxTrigger,
} from "@/components/kobra/combobox";
import { MultiSelect, type MultiSelectGroup } from "@/components/kobra/multi-select";
import { Calendar, type CalendarCaptionLayout, type CalendarLayout, type CalendarMode, type CalendarValue } from "@/components/kobra/calendar";
import { ColorPalette } from "@/components/kobra/color-palette";
import { ColorPicker, DEFAULT_COLOR_PICKER_VALUE, GRADIENT_TYPES, type ColorPickerValue } from "@/components/kobra/color-picker";
import { IconPicker } from "@/components/kobra/icon-picker";
import { MagneticDropzone } from "@/components/kobra/magnetic-dropzone";
import { formatBytes } from "@/components/kobra/_shared";
import { Stage, Variant, Variants, type KobraDemo } from "./_demo";

/** A labelled on/off switch for a demo's Kobra toggles (Animated, Periods…). */
function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Switch size="sm" value={value} onValueChange={onChange}>
      <span className="text-[13px] font-normal text-muted-foreground">{label}</span>
    </Switch>
  );
}

function Controls({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-5 gap-y-3">{children}</div>;
}

/* ------------------------------------------------------------------ checkbox */

function CheckboxDemo() {
  const [shape, setShape] = useState<"Square" | "Round">("Square");
  const s = shape === "Square" ? "square" : "round";
  const [items, setItems] = useState({ push: true, email: false, sms: false });
  const count = Object.values(items).filter(Boolean).length;
  const all: CheckedState = count === 3 ? true : count === 0 ? false : "indeterminate";
  return (
    <div className="flex flex-col gap-6">
      <Segmented value={shape} options={["Square", "Round"] as const} onChange={setShape} className="w-full max-w-56" />
      <Variants>
        <Variant label="Default · checked">
          <Checkbox shape={s} defaultValue>
            Accept terms and conditions
          </Checkbox>
        </Variant>
        <Variant label="Indeterminate (parent of three)">
          <div className="grid gap-2.5">
            <Checkbox shape={s} value={all} onValueChange={(v) => setItems({ push: v === true, email: v === true, sms: v === true })}>
              All notifications
            </Checkbox>
            <div className="grid gap-2.5 ps-6">
              {(["push", "email", "sms"] as const).map((k) => (
                <Checkbox key={k} shape={s} value={items[k]} onValueChange={(v) => setItems((p) => ({ ...p, [k]: v === true }))}>
                  {k === "sms" ? "SMS" : k[0]!.toUpperCase() + k.slice(1)}
                </Checkbox>
              ))}
            </div>
          </div>
        </Variant>
        <Variant label="With description">
          <Checkbox shape={s} description="Your agent posts a summary to #ship when a run finishes.">
            Post run summaries
          </Checkbox>
        </Variant>
        <Variant label="Invalid">
          <Checkbox shape={s} invalid description="You need to accept the terms to continue.">
            Accept terms and conditions
          </Checkbox>
        </Variant>
        <Variant label="Disabled">
          <Checkbox shape={s} disabled>
            Unchecked
          </Checkbox>
          <Checkbox shape={s} disabled defaultValue>
            Checked
          </Checkbox>
          <Checkbox shape={s} disabled defaultValue="indeterminate" aria-label="Indeterminate" />
        </Variant>
        <Variant label="Long label">
          <Checkbox shape={s} className="max-w-72">
            Let agents open pull requests against protected branches when every required check has passed and a reviewer is assigned
          </Checkbox>
        </Variant>
      </Variants>
    </div>
  );
}

/* --------------------------------------------------------------- radio group */

function RadioGroupDemo() {
  const [animated, setAnimated] = useState(true);
  return (
    <div className="flex flex-col gap-6">
      <Controls>
        <Toggle label="Animated" value={animated} onChange={setAnimated} />
      </Controls>
      <Variants>
        <Variant label="Default">
          <RadioGroup animated={animated} defaultValue="default" aria-label="Density">
            <RadioGroupItem value="default">Default</RadioGroupItem>
            <RadioGroupItem value="comfortable">Comfortable</RadioGroupItem>
            <RadioGroupItem value="compact">Compact</RadioGroupItem>
          </RadioGroup>
        </Variant>
        <Variant label="Descriptions · disabled option">
          <RadioGroup animated={animated} defaultValue="review" aria-label="Merge policy" className="max-w-80">
            <RadioGroupItem value="review" description="A person approves every pull request.">
              Review first
            </RadioGroupItem>
            <RadioGroupItem value="checks" description="Merge once all required checks pass.">
              Merge on green
            </RadioGroupItem>
            <RadioGroupItem value="direct" disabled description="Needs an admin to turn on.">
              Push to main
            </RadioGroupItem>
          </RadioGroup>
        </Variant>
        <Variant label="Horizontal">
          <RadioGroup animated={animated} orientation="horizontal" defaultValue="week" aria-label="Range">
            <RadioGroupItem value="day">Day</RadioGroupItem>
            <RadioGroupItem value="week">Week</RadioGroupItem>
            <RadioGroupItem value="month">Month</RadioGroupItem>
            <RadioGroupItem value="year">Year</RadioGroupItem>
          </RadioGroup>
        </Variant>
        <Variant label="Invalid · disabled group">
          <div className="flex flex-wrap gap-8">
            <RadioGroup animated={animated} invalid aria-label="Plan">
              <RadioGroupItem value="pro">Pro</RadioGroupItem>
              <RadioGroupItem value="max">Max</RadioGroupItem>
            </RadioGroup>
            <RadioGroup animated={animated} disabled defaultValue="a" aria-label="Locked">
              <RadioGroupItem value="a">Locked on</RadioGroupItem>
              <RadioGroupItem value="b">Locked off</RadioGroupItem>
            </RadioGroup>
          </div>
        </Variant>
      </Variants>
    </div>
  );
}

/* -------------------------------------------------------------------- switch */

function SwitchDemo() {
  const [on, setOn] = useState(false);
  return (
    <Variants>
      <Variant label="Default">
        <Switch value={on} onValueChange={setOn}>
          Airplane mode
        </Switch>
        <span className="font-mono text-xs text-muted-foreground">{on ? "on" : "off"}</span>
      </Variant>
      <Variant label="Small">
        <Switch size="sm" defaultValue>
          Wi-Fi
        </Switch>
        <Switch size="sm">Bluetooth</Switch>
      </Variant>
      <Variant label="Disabled">
        <Switch disabled>Off</Switch>
        <Switch disabled defaultValue>
          On
        </Switch>
      </Variant>
      <Variant label="No label · long label">
        <Switch aria-label="Notifications" defaultValue />
        <Switch className="max-w-72">Pause every agent in this workspace when monthly spend reaches its limit</Switch>
      </Variant>
    </Variants>
  );
}

/* -------------------------------------------------------------------- slider */

const SLIDER_TYPES = ["Single", "Range (2 knobs)", "Multiple (3 knobs)", "Stepped (10s)"] as const;
const SLIDER_TYPE: Record<(typeof SLIDER_TYPES)[number], SliderType> = {
  Single: "single",
  "Range (2 knobs)": "range",
  "Multiple (3 knobs)": "multiple",
  "Stepped (10s)": "stepped",
};

const SLIDER_START: Record<SliderType, number[]> = { single: [40], range: [25, 70], multiple: [15, 45, 80], stepped: [40] };

function SliderDemo() {
  const [preview, setPreview] = useState<(typeof SLIDER_TYPES)[number]>("Single");
  const [animated, setAnimated] = useState(true);
  const type = SLIDER_TYPE[preview];
  const [values, setValues] = useState<number[]>(SLIDER_START.single);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <select
          aria-label="Preview"
          value={preview}
          onChange={(e) => {
            const next = e.target.value as typeof preview;
            setPreview(next);
            setValues(SLIDER_START[SLIDER_TYPE[next]]);
          }}
          className="h-8 w-full max-w-60 rounded-md border border-border bg-background px-2 text-[13px] outline-none focus-visible:ring-3 focus-visible:ring-ring/25 [&>option]:bg-popover"
        >
          {SLIDER_TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <Toggle label="Animated" value={animated} onChange={setAnimated} />
      </div>
      <Stage minHeight={140}>
        <div className="flex w-full max-w-72 flex-col items-center gap-4 pt-6">
          <Slider type={type} animated={animated} value={values} onValueChange={setValues} formatValue={(v) => (type === "stepped" ? `${v}%` : v)} />
          <span className="font-mono text-xs text-muted-foreground tabular-nums" aria-live="polite">
            {values.join(" · ")}
          </span>
        </div>
      </Stage>
      <Variants>
        <Variant label="Disabled">
          <Slider disabled type="range" className="max-w-60" />
        </Variant>
        <Variant label="Custom range (0 to 50, step 5)">
          <Slider min={0} max={50} step={5} defaultValue={[20]} animated={animated} className="max-w-60" />
        </Variant>
      </Variants>
    </div>
  );
}

/* -------------------------------------------------------------------- select */

function ThemeSelect({ disabled, invalid, placeholder, defaultValue }: { disabled?: boolean; invalid?: boolean; placeholder?: string; defaultValue?: string }) {
  return (
    <Select defaultValue={defaultValue} disabled={disabled}>
      <SelectTrigger aria-label="Theme" aria-invalid={invalid || undefined} className="w-72 max-w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>Theme</SelectLabel>
          <SelectItem value="light">Light</SelectItem>
          <SelectItem value="dark">Dark</SelectItem>
          <SelectItem value="system">System</SelectItem>
        </SelectGroup>
        <SelectSeparator />
        <SelectGroup>
          <SelectLabel>Experimental</SelectLabel>
          <SelectItem value="contrast">High contrast</SelectItem>
          <SelectItem value="custom" disabled>
            Custom theme
          </SelectItem>
          <SelectItem value="long">Follow the theme of whichever app window you used most recently on this device</SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

function NativeThemeSelect({ disabled, invalid, placeholder, defaultValue }: { disabled?: boolean; invalid?: boolean; placeholder?: string; defaultValue?: string }) {
  return (
    <NativeSelect aria-label="Theme" defaultValue={defaultValue} disabled={disabled} aria-invalid={invalid || undefined} placeholder={placeholder} className="w-72 max-w-full">
      <optgroup label="Theme">
        <option value="light">Light</option>
        <option value="dark">Dark</option>
        <option value="system">System</option>
      </optgroup>
      <optgroup label="Experimental">
        <option value="contrast">High contrast</option>
        <option value="custom" disabled>
          Custom theme
        </option>
        <option value="long">Follow the theme of whichever app window you used most recently on this device</option>
      </optgroup>
    </NativeSelect>
  );
}

function SelectDemo() {
  const [preview, setPreview] = useState<"Custom" | "Native">("Custom");
  const S = preview === "Custom" ? ThemeSelect : NativeThemeSelect;
  return (
    <div className="flex flex-col gap-6">
      <Segmented value={preview} options={["Custom", "Native"] as const} onChange={setPreview} className="w-full max-w-56" />
      <Variants>
        <Variant label="Default">
          <S defaultValue="system" />
        </Variant>
        <Variant label="Placeholder">
          <S placeholder="Pick a theme" />
        </Variant>
        <Variant label="Long option text">
          <S defaultValue="long" />
        </Variant>
        <Variant label="Invalid">
          <S invalid placeholder="Pick a theme" />
        </Variant>
        <Variant label="Disabled">
          <S disabled defaultValue="dark" />
        </Variant>
      </Variants>
    </div>
  );
}

/* ------------------------------------------------------------------ combobox */

const FRAMEWORKS: MultiSelectGroup[] = [
  {
    label: "React",
    options: [
      { value: "next", label: "Next.js" },
      { value: "remix", label: "Remix" },
      { value: "astro", label: "Astro" },
      { value: "gatsby", label: "Gatsby" },
    ],
  },
  {
    label: "Other frameworks",
    options: [
      { value: "sveltekit", label: "SvelteKit" },
      { value: "nuxt", label: "Nuxt" },
      { value: "solidstart", label: "SolidStart" },
      { value: "tanstack", label: "TanStack Start" },
      { value: "qwik", label: "Qwik City" },
    ],
  },
  {
    label: "Legacy",
    options: [
      { value: "ember", label: "Ember", disabled: true },
      { value: "backbone", label: "Backbone with a hand-rolled router and a very long name", disabled: true },
    ],
  },
];

function FrameworkCombobox({ defaultValue, disabled, invalid, onValueChange }: { defaultValue?: string; disabled?: boolean; invalid?: boolean; onValueChange?: (v: string | null) => void }) {
  return (
    <Combobox defaultValue={defaultValue ?? null} disabled={disabled} invalid={invalid} onValueChange={onValueChange} className="w-72 max-w-full">
      <ComboboxControl>
        <ComboboxInput placeholder="Pick a framework" aria-label="Framework" />
        <ComboboxClear />
        <ComboboxTrigger />
      </ComboboxControl>
      <ComboboxContent>
        <ComboboxEmpty />
        <ComboboxList>
          {FRAMEWORKS.map((g, i) => (
            <div key={g.label}>
              {i > 0 && <ComboboxSeparator />}
              <ComboboxGroup>
                <ComboboxGroupLabel>{g.label}</ComboboxGroupLabel>
                {g.options.map((o) => (
                  <ComboboxItem key={o.value} value={o.value} label={o.label} disabled={o.disabled} />
                ))}
              </ComboboxGroup>
            </div>
          ))}
        </ComboboxList>
      </ComboboxContent>
      <ComboboxStatus />
    </Combobox>
  );
}

function ComboboxDemo() {
  const [value, setValue] = useState<string | null>(null);
  return (
    <Variants>
      <Variant label="Default">
        <div className="flex w-full flex-col gap-2">
          <FrameworkCombobox onValueChange={setValue} />
          <span className="font-mono text-xs text-muted-foreground">value: {value ?? "null"}</span>
        </div>
      </Variant>
      <Variant label="With a value (clear button)">
        <FrameworkCombobox defaultValue="sveltekit" />
      </Variant>
      <Variant label="Invalid">
        <FrameworkCombobox invalid />
      </Variant>
      <Variant label="Disabled">
        <FrameworkCombobox disabled defaultValue="next" />
      </Variant>
    </Variants>
  );
}

/* -------------------------------------------------------------- multi select */

function MultiSelectDemo() {
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <Variants>
      <Variant label="Default">
        <div className="flex w-full flex-col gap-2">
          <MultiSelect options={FRAMEWORKS} value={picked} onValueChange={setPicked} className="w-72 max-w-full" />
          <span className="font-mono text-xs text-muted-foreground">[{picked.join(", ")}]</span>
        </div>
      </Variant>
      <Variant label="Overflow (+2)">
        <MultiSelect options={FRAMEWORKS} defaultValue={["next", "remix", "astro", "sveltekit", "nuxt"]} className="w-72 max-w-full" />
      </Variant>
      <Variant label="Max 2">
        <MultiSelect options={FRAMEWORKS} maxCount={2} defaultValue={["next"]} placeholder="Pick up to two" className="w-72 max-w-full" />
      </Variant>
      <Variant label="Invalid · disabled">
        <div className="grid w-full gap-3">
          <MultiSelect options={FRAMEWORKS} invalid className="w-72 max-w-full" />
          <MultiSelect options={FRAMEWORKS} disabled defaultValue={["qwik"]} className="w-72 max-w-full" />
        </div>
      </Variant>
    </Variants>
  );
}

/* --------------------------------------------------------- magnetic dropzone */

const SAMPLES = [
  { name: "Brief.rtf", size: 207, type: "application/rtf" },
  { name: "Budget.csv", size: 70, type: "text/csv" },
  { name: "Large.txt", size: 2 * 1024 * 1024, type: "text/plain" },
];

function MagneticDropzoneDemo() {
  const [animated, setAnimated] = useState(true);
  const [multiple, setMultiple] = useState(false);
  const [disabled, setDisabled] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  return (
    <div className="flex flex-col gap-5">
      <Controls>
        <Toggle label="Animated" value={animated} onChange={setAnimated} />
        <Toggle label="Multiple" value={multiple} onChange={setMultiple} />
        <Toggle label="Disabled" value={disabled} onChange={setDisabled} />
      </Controls>
      <div className="mx-auto w-full max-w-xl">
        <MagneticDropzone animated={animated} multiple={multiple} disabled={disabled} samples={SAMPLES} files={files} onFilesChange={setFiles} />
      </div>
      <p className="text-center font-mono text-xs text-muted-foreground" aria-live="polite">
        {files.length ? files.map((f) => `${f.name} (${formatBytes(f.size)})`).join(", ") : "No files yet"}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ calendar */

const CAL_LANGS = [
  ["en-US", "English"],
  ["ar", "Arabic"],
  ["fa", "Persian"],
  ["th", "Thai"],
  ["zh-TW", "Traditional Chinese"],
  ["ja", "Japanese"],
] as const;
const CAL_SYSTEMS = [
  ["gregory", "Gregorian"],
  ["islamic-umalqura", "Hijri"],
  ["islamic-civil", "Hijri civil"],
  ["persian", "Persian"],
  ["buddhist", "Buddhist"],
  ["roc", "Minguo"],
  ["japanese", "Japanese"],
] as const;

function DemoSelect<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="font-mono text-[11px] tracking-wide text-tertiary uppercase">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-8 min-w-0 rounded-md border border-border bg-background px-2 text-[13px] text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/25 [&>option]:bg-popover"
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

function describeCalendarValue(v: CalendarValue, locale: string, calendar: string): string {
  let f: Intl.DateTimeFormat;
  try {
    f = new Intl.DateTimeFormat(locale, { calendar, dateStyle: "medium" });
  } catch {
    f = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
  }
  if (v == null) return "Nothing selected";
  if (v instanceof Date) return f.format(v);
  if (Array.isArray(v)) return v.length ? `${v.length} day${v.length === 1 ? "" : "s"}: ${v.slice(0, 3).map((d) => f.format(d)).join(", ")}${v.length > 3 ? "…" : ""}` : "Nothing selected";
  if (!v.from) return "Nothing selected";
  return v.to ? f.formatRange(v.from, v.to) : `${f.format(v.from)} → pick an end`;
}

function CalendarDemo() {
  const [periods, setPeriods] = useState<"on" | "off">("on");
  const [layout, setLayout] = useState<CalendarLayout>("default");
  const [mode, setMode] = useState<CalendarMode>("range");
  const [caption, setCaption] = useState<CalendarCaptionLayout>("label");
  const [disabled, setDisabled] = useState<"none" | "future" | "past" | "all">("none");
  const [months, setMonths] = useState<"1" | "2">("2");
  const [locale, setLocale] = useState<string>("en-US");
  const [calendar, setCalendar] = useState<string>("gregory");
  const [value, setValue] = useState<CalendarValue>(() => {
    const t = new Date();
    return { from: t, to: new Date(t.getFullYear(), t.getMonth(), t.getDate() + 4) };
  });
  const changeMode = (m: CalendarMode) => {
    setMode(m);
    setValue(m === "single" ? null : m === "multiple" ? [] : {});
  };
  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <DemoSelect label="Periods" value={periods} options={[["on", "On"], ["off", "Off"]]} onChange={setPeriods} />
        <DemoSelect label="Layout" value={layout} options={[["default", "Default"], ["compact", "Compact"]]} onChange={setLayout} />
        <DemoSelect label="Mode" value={mode} options={[["single", "Single"], ["multiple", "Multiple"], ["range", "Range"]]} onChange={changeMode} />
        <DemoSelect
          label="Caption"
          value={caption}
          options={[["label", "Label"], ["dropdown", "Dropdown"], ["dropdown-months", "Dropdown months"], ["dropdown-years", "Dropdown years"]]}
          onChange={setCaption}
        />
        <DemoSelect label="Disabled" value={disabled} options={[["none", "None"], ["future", "Future"], ["past", "Past"], ["all", "All (disabled)"]]} onChange={setDisabled} />
        <DemoSelect label="Months" value={months} options={[["1", "1"], ["2", "2"]]} onChange={setMonths} />
        <DemoSelect label="Language" value={locale} options={CAL_LANGS} onChange={setLocale} />
        <DemoSelect label="Calendar" value={calendar} options={CAL_SYSTEMS} onChange={setCalendar} />
      </div>
      <div className="flex min-w-0 justify-center overflow-x-auto rounded-lg bg-background p-3 sm:p-6">
        <Calendar
          mode={mode}
          value={value}
          onValueChange={setValue}
          periods={periods === "on"}
          layout={layout}
          captionLayout={caption}
          disabled={disabled === "none" ? false : disabled === "all" ? true : disabled}
          numberOfMonths={Number(months)}
          locale={locale}
          calendar={calendar}
        />
      </div>
      <p aria-live="polite" className="truncate text-center text-[13px] text-muted-foreground" dir="auto">
        {describeCalendarValue(value, locale, calendar)}
      </p>
    </div>
  );
}

const calendarDemo: KobraDemo = {
  slug: "calendar",
  name: "Calendar",
  category: "Form controls",
  description: "A date selection calendar.",
  differences:
    "Our own date grid on Intl instead of React Day Picker: `calendar` (an Intl calendar id) replaces Kobra's dateLib and `locale` takes a BCP 47 tag; numerals default to the locale's own. Period picks are a tab row above the grid rather than a caption dropdown. Selected days are ink, not blue; the range band is a tone. The demo adds an All option to Disabled for the fully disabled state.",
  render: () => <CalendarDemo />,
};

/* ------------------------------------------------------------------- colours */

function ColorPaletteDemo() {
  const [value, setValue] = useState("");
  return (
    <Variants>
      <Variant label="Default · pick a swatch">
        <div className="flex w-full flex-col items-center gap-3">
          <ColorPalette value={value} onValueChange={setValue} />
          <span className="font-mono text-xs text-muted-foreground" aria-live="polite">
            {value ? value.toUpperCase() : "Nothing picked"}
          </span>
        </div>
      </Variant>
      <Variant label="Small · disabled">
        <div className="flex w-full flex-wrap items-center justify-center gap-6">
          <ColorPalette size={150} aria-label="Small palette" />
          <ColorPalette size={150} disabled aria-label="Disabled palette" />
        </div>
      </Variant>
    </Variants>
  );
}

function ColorPickerDemo() {
  const [mode, setMode] = useState<"Gradient" | "Solid">("Gradient");
  const [value, setValue] = useState<ColorPickerValue>(DEFAULT_COLOR_PICKER_VALUE);
  const g = value.gradient;
  return (
    <div className="flex flex-col gap-4">
      <Segmented value={mode} options={["Gradient", "Solid"] as const} onChange={setMode} className="w-full max-w-60 self-center" />
      <Stage minHeight={0} className="p-3 sm:p-6">
        <ColorPicker mode={mode === "Gradient" ? "gradient" : "solid"} value={value} onValueChange={setValue} />
      </Stage>
      <p className="text-center font-mono text-[11px] break-words text-muted-foreground" aria-live="polite">
        {mode === "Gradient"
          ? `${GRADIENT_TYPES.find((t) => t.value === g.type)?.label} · ${g.stops.length} stops · ${[...g.stops]
              .sort((a, b) => a.position - b.position)
              .map((s) => `${s.color.toUpperCase()} ${Math.round(s.position)}%`)
              .join(", ")}`
          : `${value.solid.color.toUpperCase()} · ${value.solid.opacity}%`}
      </p>
    </div>
  );
}

function IconPickerDemo() {
  const [icon, setIcon] = useState("crown");
  const [color, setColor] = useState<string | undefined>(undefined);
  return (
    <div className="flex flex-col gap-6">
      <Stage minHeight={0} className="p-4 sm:p-8">
        <IconPicker iconValue={icon} onIconChange={setIcon} value={color} onValueChange={setColor} />
      </Stage>
      <Variants>
        <Variant label="Custom action, few colours">
          <IconPicker
            defaultIconValue="rocket"
            action={<Pencil className="size-4" />}
            colors={[
              { name: "Ember", color: [18, 82, 55] },
              { name: "Moss", color: [125, 40, 42] },
              { name: "Ocean", color: [205, 80, 45] },
              { name: "Plum", color: [295, 45, 42] },
              { name: "Ink", color: [0, 0, 14] },
            ]}
          />
        </Variant>
        <Variant label="Value readout">
          <span className="font-mono text-xs text-muted-foreground">
            icon: {icon} · colour: {color ? color.toUpperCase() : "default (Copper)"}
          </span>
        </Variant>
      </Variants>
    </div>
  );
}

const colorPaletteDemo: KobraDemo = {
  slug: "color-palette",
  name: "Color Palette",
  category: "Form controls",
  description: "A wheel of nineteen swatches, hue around and saturation inward.",
  differences:
    "Twelve hues outside, six pale tints inside and white in the centre, on a card-tone plate with a rainbow rim; Kobra's swatches drift into place on load, ours sit still. Selection is a radio group with arrow keys; the ring is ink.",
  render: () => <ColorPaletteDemo />,
};

const colorPickerDemo: KobraDemo = {
  slug: "color-picker",
  name: "Color Picker",
  category: "Form controls",
  description: "A gradient and solid picker, with draggable stops and a hex field.",
  differences:
    "Mesh is approximated with soft radial blobs along the handle line, and Diamond is axis-aligned (its size follows the handles, its rotation doesn't). The type select is the native control; each stop's swatch opens the solid picker in a popover. The eyedropper shows only where the browser has one.",
  render: () => <ColorPickerDemo />,
};

const iconPickerDemo: KobraDemo = {
  slug: "icon-picker",
  name: "Icon Picker",
  category: "Form controls",
  description: "An icon and its color, picked together.",
  differences:
    "Icons are Phosphor (filled) from our registry, and the grid opens in a searchable popover instead of Kobra's tray that slides out of the button. The selected swatch's ring glides between swatches.",
  render: () => <IconPickerDemo />,
};

export const demos: KobraDemo[] = [
  {
    slug: "checkbox",
    name: "Checkbox",
    category: "Form controls",
    description: "A binary or indeterminate selection control.",
    differences:
      "Radix Checkbox instead of Base UI. Adds a description line and an `invalid` prop; the check draws itself in (instant under reduced motion). Checked boxes are ink.",
    render: () => <CheckboxDemo />,
  },
  {
    slug: "radio-group",
    name: "Radio Group",
    category: "Form controls",
    description: "A single choice from several options.",
    differences:
      "Radix RadioGroup instead of Base UI. The animated dot is one shared element that springs between options (motion layout). Items take a label and description directly.",
    render: () => <RadioGroupDemo />,
  },
  {
    slug: "switch",
    name: "Switch",
    category: "Form controls",
    description: "A control for toggling a setting.",
    differences: "Radix Switch. The thumb stretches toward its destination while pressed; adds a small size and takes its label as children.",
    render: () => <SwitchDemo />,
  },
  {
    slug: "slider",
    name: "Slider",
    category: "Form controls",
    description: "A value selected along a range, with a liquid handle from Gooey.",
    differences:
      "Radix Slider for input; the liquid look is our own SVG goo filter (blur plus alpha threshold) over the fill and knobs rather than Gooey. Adds a value bubble while dragging or stepping with keys, and tick marks for the stepped type. `value` is always an array.",
    render: () => <SliderDemo />,
  },
  {
    slug: "select",
    name: "Select",
    category: "Form controls",
    description: "An option picker, as a styled menu or the native control.",
    differences:
      "Radix Select (popper positioned under the trigger) instead of Base UI's item-aligned menu. The native variant is a separate NativeSelect part with a placeholder option.",
    render: () => <SelectDemo />,
  },
  {
    slug: "combobox",
    name: "Combobox",
    category: "Form controls",
    description: "A searchable option picker.",
    differences:
      "Our own combobox (Radix Popover only positions the list). Parts are named differently from Kobra's Base UI set; matched text is emphasised with weight and an underline rather than colour.",
    render: () => <ComboboxDemo />,
  },
  {
    slug: "multi-select",
    name: "Multi Select",
    category: "Form controls",
    description: "Several values picked from one list, as chips.",
    differences: "Takes `options` (flat or grouped) as data. Adds `maxCount` with a note when full, and `maxVisible` folding extra chips into a \"+N\" chip.",
    render: () => <MultiSelectDemo />,
  },
  calendarDemo,
  colorPaletteDemo,
  colorPickerDemo,
  iconPickerDemo,
  {
    slug: "magnetic-dropzone",
    name: "Magnetic Dropzone",
    category: "Form controls",
    description: "A drop target that leans toward the file you are carrying.",
    differences:
      "The lean is a spring on the zone's position and tilt, driven by the pointer during any file drag on the page; no canvas effect. Samples are a `samples` prop, and keyboard carrying also takes arrow keys to move the file. Rejections say why (type or size) and shake the zone.",
    render: () => <MagneticDropzoneDemo />,
  },
];
