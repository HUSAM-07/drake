// Kobra demos for /brand: see _demo.tsx. The layout-nav group: Layout (card, accordion,
// collapsible, aspect-ratio, logo-carousel, separator, scroll-area, resizable, direction) and
// Navigation (tabs, breadcrumb, pagination, sidebar, menubar).
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ToggleGroup } from "radix-ui";
import { Segmented } from "@/components/ui";
import { Switch } from "@/components/ui/switch";
import { IntegrationLogo, type Integration } from "@/components/IntegrationLogo";
import {
  Activity,
  ArrowRight,
  Bell,
  Blocks,
  ChartLine,
  Check,
  ChevronsUpDown,
  Code,
  Database,
  Folder,
  Gauge,
  Globe,
  House,
  Inbox,
  Languages,
  LayoutGrid,
  LogOut,
  Plus,
  Rocket,
  Rows,
  Search,
  Settings,
  Share,
  ShieldCheck,
  Terminal,
  Trash2,
} from "@/components/icons-kobra";
import { cn, DUR, EASE, morphSpring, useReducedMotion } from "@/components/kobra/_shared";
import { Badge } from "@/components/kobra/badge";
import { Button } from "@/components/kobra/button";
import { Kbd, MOD_KEY } from "@/components/kobra/kbd";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardImage, CardTitle } from "@/components/kobra/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/kobra/accordion";
import { Collapsible, CollapsibleContent, CollapsibleTrigger, rowDelay } from "@/components/kobra/collapsible";
import { AspectRatio } from "@/components/kobra/aspect-ratio";
import { LogoCarousel, LogoCarouselItem } from "@/components/kobra/logo-carousel";
import { Separator } from "@/components/kobra/separator";
import { ScrollArea } from "@/components/kobra/scroll-area";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/kobra/resizable";
import { DirectionProvider, type Dir } from "@/components/kobra/direction";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/kobra/tabs";
import { Breadcrumb, BreadcrumbEllipsis, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/kobra/breadcrumb";
import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious, paginationRange } from "@/components/kobra/pagination";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
  useSidebarConfig,
  type SidebarAnimations,
} from "@/components/kobra/sidebar";
import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarGroup,
  MenubarItem,
  MenubarLabel,
  MenubarMenu,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarShortcut,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
  menuItemClass,
  menuSurfaceClass,
} from "@/components/kobra/menubar";
import { DropdownMenu } from "radix-ui";
import { PEOPLE, Stage, Variant, Variants, photo, type KobraDemo } from "./_demo";

// ---------------------------------------------------------------- shared bits

/** A labelled native select for demo control panels. */
function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly T[]; onChange: (v: T) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-[13px]">
      <span className="text-muted-foreground">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-8 min-w-28 rounded-lg bg-background px-2 text-[13px] text-foreground capitalize ring-1 ring-border outline-none focus-visible:ring-strong"
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-[13px]">
      <span className="text-muted-foreground">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

/** A pressable chip for multi-select flags. */
function Flag({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={cn(
        "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring/30",
        on ? "bg-secondary text-foreground" : "text-tertiary ring-1 ring-border hover:text-muted-foreground",
      )}
    >
      {on && <Check weight="bold" className="size-3" />}
      {label}
    </button>
  );
}

const sc = (key: string, shift = false) => (MOD_KEY === "⌘" ? `${shift ? "⇧" : ""}⌘${key}` : `Ctrl+${shift ? "Shift+" : ""}${key}`);

// ---------------------------------------------------------------- card

function CardDemo() {
  return (
    <Variants cols={3}>
      <Variant label="Destination">
        <Card className="w-full max-w-80">
          <CardImage src={photo(1015, 640, 427)} alt="A river winding through a green valley under steep ridges" />
          <CardHeader>
            <CardTitle>Lofoten</CardTitle>
            <CardDescription location>Nordland, Norway</CardDescription>
          </CardHeader>
          <CardContent>A chain of granite islands north of the Arctic Circle. Red fishing cabins on stilts, white beaches you wouldn't expect, and a sun that doesn't set from late May to mid July.</CardContent>
        </Card>
      </Variant>
      <Variant label="Settings, with footer">
        <Card className="w-full max-w-80">
          <CardHeader>
            <CardTitle>Deploy previews</CardTitle>
            <CardDescription>Every pull request gets its own URL.</CardDescription>
            <CardAction>
              <Badge tone="success" size="sm">
                On
              </Badge>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-2 text-[13px]">
            <div className="flex items-center justify-between gap-3">
              <span>Comment on the PR</span>
              <Switch defaultChecked aria-label="Comment on the PR" />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span>Password-protect previews</span>
              <Switch aria-label="Password-protect previews" />
            </div>
          </CardContent>
          <CardFooter className="justify-end">
            <Button variant="ghost" size="sm">
              Cancel
            </Button>
            <Button size="sm">Save</Button>
          </CardFooter>
        </Card>
      </Variant>
      <Variant label="Size sm, long title">
        <Card size="sm" className="w-full max-w-80">
          <CardHeader>
            <CardTitle className="line-clamp-2" title="Quarterly infrastructure review for the shipwith-web and shipwith-api deployments across every region">
              Quarterly infrastructure review for the shipwith-web and shipwith-api deployments across every region
            </CardTitle>
            <CardDescription icon={<Folder />}>platform-team / reviews / 2026-q3-infrastructure-and-cost-review</CardDescription>
          </CardHeader>
          <CardContent>Titles wrap and clamp at two lines (the full text is in the tooltip); meta rows truncate.</CardContent>
        </Card>
      </Variant>
    </Variants>
  );
}

// ---------------------------------------------------------------- accordion

const FAQ = [
  { id: "what", q: "What is shipwith?", a: "A place where agents do the work: they read the spec, open the pull request, and wait for your review." },
  { id: "theme", q: "How do I theme it?", a: "Every colour is a semantic token in index.css. Change the token and both light and dark follow." },
  { id: "type", q: "Which typeface is it set in?", a: "Switzer for words and JetBrains Mono for anything a machine wrote: code, IDs, times." },
  { id: "icons", q: "Where do the icons come from?", a: "Phosphor, through one registry file, so swapping a glyph is a one-line change." },
];

function AccordionDemo() {
  const [variant, setVariant] = useState<"Primary" | "Secondary">("Primary");
  const [mode, setMode] = useState<"Single" | "Multiple">("Single");
  const [extra, setExtra] = useState<{ id: string; q: string }[]>([]);
  const [open, setOpen] = useState<string[]>(["what"]);
  const [ask, setAsk] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = ask.trim();
    if (!q) return;
    const id = `ask-${extra.length}`;
    setExtra((x) => [...x, { id, q }]);
    setOpen((o) => (mode === "Multiple" ? [...o, id] : [id]));
    setAsk("");
  };
  const v = variant === "Primary" ? "primary" : "secondary";
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Segmented value={variant} options={["Primary", "Secondary"] as const} onChange={setVariant} />
        <Segmented value={mode} options={["Single", "Multiple"] as const} onChange={(m) => (setMode(m), setOpen((o) => o.slice(0, 1)))} />
      </div>
      <Stage className="items-start">
        <div className="w-full max-w-[34rem]">
          <Accordion key={mode} variant={v} multiple={mode === "Multiple"} value={open} onValueChange={setOpen}>
            {FAQ.map((f) => (
              <AccordionItem key={f.id} value={f.id}>
                <AccordionTrigger>{f.q}</AccordionTrigger>
                <AccordionContent>{f.a}</AccordionContent>
              </AccordionItem>
            ))}
            <AccordionItem value="billing" disabled>
              <AccordionTrigger>Can I pay yearly? (disabled)</AccordionTrigger>
              <AccordionContent>Not yet.</AccordionContent>
            </AccordionItem>
            {extra.map((x) => (
              <AccordionItem key={x.id} value={x.id}>
                <AccordionTrigger>{x.q}</AccordionTrigger>
                <AccordionContent>Thanks. We'll answer this one by email, usually within a day.</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
          <form onSubmit={submit} className={cn("flex items-center gap-3", v === "primary" ? "border-t border-border py-4" : "mt-2 rounded-xl bg-elevated px-4 py-2.5 k-raise")}>
            <input
              value={ask}
              onChange={(e) => setAsk(e.target.value)}
              aria-label="Ask anything else"
              placeholder="Ask anything else"
              className="min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-tertiary"
            />
            <Button type="submit" variant="ghost" size="icon-sm" disabled={!ask.trim()} aria-label="Ask">
              <ArrowRight className="rtl:-scale-x-100" />
            </Button>
          </form>
        </div>
      </Stage>
    </div>
  );
}

// ---------------------------------------------------------------- collapsible

function OrderCard({ disabled = false }: { disabled?: boolean }) {
  return (
    <Collapsible defaultOpen={!disabled} disabled={disabled} className="w-full max-w-80">
      <div className="flex items-center justify-between gap-4 pb-3">
        <p className="text-[15px] font-medium">Order #4189</p>
        <CollapsibleTrigger asChild>
          <Button variant="secondary" size="icon-sm" rounded={false} aria-label="Toggle order details" disabled={disabled}>
            <ChevronsUpDown />
          </Button>
        </CollapsibleTrigger>
      </div>
      <div className="flex items-center justify-between gap-3 rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-border">
        <span className="text-muted-foreground">Status</span>
        <Badge tone="success">Shipped</Badge>
      </div>
      <CollapsibleContent>
        <div className="flex flex-col gap-2.5 pt-2.5">
          <div data-collapsible-row style={rowDelay(0)} className="rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-border">
            <p className="font-medium">Shipping address</p>
            <p className="text-muted-foreground">221 Mission St, San Francisco</p>
          </div>
          <div data-collapsible-row style={rowDelay(1)} className="rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-border">
            <p className="font-medium">Items</p>
            <p className="text-muted-foreground">2× Field Notes, 1× Brass pen</p>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

// ---------------------------------------------------------------- aspect ratio

const RATIOS = [
  { label: "21 / 9", value: 21 / 9 },
  { label: "16 / 9", value: 16 / 9 },
  { label: "3 / 2", value: 3 / 2 },
  { label: "4 / 3", value: 4 / 3 },
  { label: "1 / 1", value: 1 },
  { label: "9 / 16", value: 9 / 16 },
];

function AspectRatioDemo() {
  const reduced = useReducedMotion();
  const [label, setLabel] = useState("16 / 9");
  const ratio = RATIOS.find((r) => r.label === label)!.value;
  return (
    <div className="flex w-full flex-col items-center gap-5">
      <div className="@container flex aspect-square w-80 max-w-full items-center justify-center">
        <motion.div initial={false} animate={{ width: ratio >= 1 ? "100%" : `${ratio * 100}%` }} transition={{ duration: reduced ? 0 : DUR.slow, ease: EASE }}>
          <AspectRatio ratio={ratio} className="rounded-xl bg-muted ring-1 ring-border-faint">
            {/* The photo keeps its scale; the frame crops it. */}
            <div className="absolute top-1/2 left-1/2 size-[100cqw] -translate-x-1/2 -translate-y-1/2">
              <img src={photo(1039, 700, 700)} alt="A waterfall between mossy rocks" className="size-full object-cover" draggable={false} />
            </div>
          </AspectRatio>
        </motion.div>
      </div>
      <ToggleGroup.Root type="single" value={label} onValueChange={(v) => v && setLabel(v)} aria-label="Aspect ratio" className="relative inline-flex rounded-full bg-muted p-1">
        {RATIOS.map((r) => {
          const w = r.value >= 1 ? 18 : 18 * r.value;
          const h = r.value >= 1 ? 18 / r.value : 18;
          return (
            <ToggleGroup.Item
              key={r.label}
              value={r.label}
              aria-label={r.label}
              title={r.label}
              data-sound="select"
              className="relative flex h-8 w-10 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30 data-[state=on]:text-foreground"
            >
              {label === r.label && <motion.span layoutId="aspect-ratio-pill" transition={reduced ? { duration: 0 } : morphSpring} className="absolute inset-0 rounded-full bg-background k-raise" />}
              <span aria-hidden className="relative block rounded-[3px] border-[1.5px] border-current" style={{ width: w, height: h }} />
            </ToggleGroup.Item>
          );
        })}
      </ToggleGroup.Root>
      <span aria-live="polite" className="font-mono text-[11px] text-tertiary">
        ratio {label}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- logo carousel

const LOGOS: Integration[] = ["github", "supabase", "cloudflare", "vercel", "slack", "openai", "claude", "gemini", "gmail", "google-drive", "telegram", "openrouter", "google-docs", "google"];
const LOGO_NAMES: Record<Integration, string> = {
  anthropic: "Anthropic",
  xai: "xAI",
  github: "GitHub",
  supabase: "Supabase",
  cloudflare: "Cloudflare",
  vercel: "Vercel",
  slack: "Slack",
  openai: "OpenAI",
  claude: "Claude",
  gemini: "Gemini",
  gmail: "Gmail",
  "google-drive": "Drive",
  telegram: "Telegram",
  openrouter: "OpenRouter",
  "google-docs": "Docs",
  google: "Google",
};

function Logos({ slots, interval }: { slots: number; interval?: number }) {
  return (
    <LogoCarousel slots={slots} interval={interval} aria-label="Works with">
      {LOGOS.map((l) => (
        <LogoCarouselItem key={l} name={LOGO_NAMES[l]} logo={<IntegrationLogo name={l} size={22} />} />
      ))}
    </LogoCarousel>
  );
}

// ---------------------------------------------------------------- scroll area

const CHIPS = ["Overview", "Deployments", "Analytics", "Speed Insights", "Logs", "Storage", "Functions", "Firewall", "Domains", "Integrations", "Usage", "Settings"];

function ScrollAreaDemo() {
  const [fade, setFade] = useState(true);
  return (
    <div className="space-y-5">
      <div className="w-fit">
        <Toggle label="Fade edges" checked={fade} onChange={setFade} />
      </div>
      <Variants cols={3}>
        <Variant label="Vertical, 20 rows">
          <ScrollArea fade={fade} label="Rows" className="h-48 w-full max-w-72 rounded-xl bg-background ring-1 ring-border">
            <div className="space-y-3 p-4">
              {Array.from({ length: 20 }, (_, i) => (
                <p key={i} className="text-sm">
                  Scrollable row {i + 1}
                </p>
              ))}
            </div>
          </ScrollArea>
        </Variant>
        <Variant label="Horizontal">
          <ScrollArea orientation="horizontal" fade={fade} label="Sections" className="w-full max-w-72 rounded-xl bg-background ring-1 ring-border">
            <div className="flex w-max gap-2 p-3">
              {CHIPS.map((c) => (
                <span key={c} className="rounded-full bg-muted px-3 py-1.5 text-[13px] whitespace-nowrap">
                  {c}
                </span>
              ))}
            </div>
          </ScrollArea>
        </Variant>
        <Variant label="Both">
          <ScrollArea orientation="both" fade={fade} label="Build log" className="h-48 w-full max-w-72 rounded-xl bg-background ring-1 ring-border">
            <pre className="w-max p-4 font-mono text-xs leading-6 text-muted-foreground">
              {Array.from({ length: 24 }, (_, i) => `[12:04:${String(i * 2).padStart(2, "0")}] build step ${i + 1}: compiled apps/web/src/components/kobra/${["card", "tabs", "sidebar", "menubar"][i % 4]}.tsx in ${(20 + i * 7) % 90}ms`).join("\n")}
            </pre>
          </ScrollArea>
        </Variant>
      </Variants>
    </div>
  );
}

// ---------------------------------------------------------------- resizable

const SNAPS = ["Off", "10%", "20%", "25%", "33%", "50%"] as const;
type Snap = (typeof SNAPS)[number];
const snapStep = (s: Snap) => (s === "Off" ? 0 : s === "33%" ? 100 / 3 : parseInt(s, 10));

function Reading({ n, title, img, alt, children }: { n: string; title: string; img: string; alt: string; children: ReactNode }) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-2xl bg-card p-2.5 pb-0 ring-1 ring-border select-none">
      <img src={img} alt={alt} draggable={false} className="h-32 w-full shrink-0 rounded-xl object-cover" />
      <div className="relative min-h-0 flex-1">
        <div className="k-fade-y h-full overflow-y-auto overscroll-contain px-2 pt-3 pb-10 [scrollbar-width:none]">
          <p className="text-[13px] text-muted-foreground">Reading #{n}</p>
          <h3 className="mt-0.5 text-lg font-medium tracking-tight text-balance">{title}</h3>
          <p className="mt-2 text-sm leading-relaxed text-pretty text-foreground-2">{children}</p>
        </div>
        <span className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
          <span className="rounded-full bg-card px-2.5 py-0.5 font-mono text-xs text-muted-foreground tabular-nums ring-1 ring-border">{n}</span>
        </span>
      </div>
    </article>
  );
}

function ResizableDemo() {
  const [snap, setSnap] = useState<Snap>("Off");
  const [layout, setLayout] = useState<number[]>([50, 50]);
  const box = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBoxW(e?.contentRect.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const step = snapStep(snap) || 25;
  const next = () => {
    const stops: number[] = [];
    for (let p = step; p < 100 - 0.01; p += step) if (p >= 25 - 0.01 && p <= 75 + 0.01) stops.push(p);
    const cur = layout[0] ?? 50;
    const to = stops.find((p) => p > cur + 0.5) ?? stops[0] ?? 50;
    setLayout([to, 100 - to]);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[13px] text-muted-foreground">Snap</span>
        <div className="w-fit max-w-full">
          <Segmented value={snap} options={SNAPS} onChange={setSnap} />
        </div>
      </div>
      <div ref={box} className="h-[21rem] w-full">
        <ResizablePanelGroup direction="horizontal" snap={snapStep(snap)} layout={layout} onLayout={setLayout} className="gap-0">
          <ResizablePanel defaultSize={50} minSize={25} className="pe-2">
            <Reading n="01" title="Ship small." img={photo(180, 800, 400)} alt="A laptop and a notebook on a desk">
              A pull request that does one thing gets read. A reviewer can hold it in their head, run it, and say yes before lunch. Big ones wait for a quiet afternoon that never
              comes. Split the refactor from the feature, land the migration first, and let each change earn its own merge.
            </Reading>
          </ResizablePanel>
          <ResizableHandle withHandle aria-label="Resize readings" />
          <ResizablePanel defaultSize={50} minSize={25} className="ps-2">
            <Reading n="02" title="Read the logs first." img={photo(1043, 800, 400)} alt="">
              Most bugs have already confessed. The stack trace names the file, the timestamp names the deploy, and the request id ties the two together. Before forming a theory,
              scroll up. Ten minutes in the logs saves an afternoon of guessing, and the fix is usually smaller than the fear.
            </Reading>
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
      <div aria-live="polite" className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted-foreground tabular-nums">
        <span className="rounded-full bg-background px-2.5 py-1 ring-1 ring-border">W {Math.round(((layout[0] ?? 0) / 100) * boxW)}px</span>
        <span className="rounded-full bg-background px-2.5 py-1 ring-1 ring-border">W {Math.round(((layout[1] ?? 0) / 100) * boxW)}px</span>
        <Button size="sm" onClick={next} aria-label="Move the divider to the next stop">
          Next stop
        </Button>
        <span className="font-sans text-tertiary">Drag, use the arrow keys, or double-click the handle to reset.</span>
      </div>
      <Variant label="Vertical, collapsible terminal (drag it down, or focus the handle and press Enter)">
        <div className="h-56 w-full overflow-hidden rounded-xl bg-background ring-1 ring-border">
          <ResizablePanelGroup direction="vertical">
            <ResizablePanel defaultSize={65} minSize={30}>
              <pre className="h-full overflow-auto p-3 font-mono text-xs leading-5 text-foreground-2">
                {`export function ship(change: Change) {\n  if (!change.reviewed) return wait(change);\n  return deploy(change, { preview: true });\n}`}
              </pre>
            </ResizablePanel>
            <ResizableHandle withHandle aria-label="Resize terminal" />
            <ResizablePanel defaultSize={35} minSize={20} collapsible>
              <div className="flex h-full flex-col bg-card">
                <span className="flex items-center gap-1.5 px-3 pt-2 font-mono text-[11px] text-tertiary uppercase">
                  <Terminal className="size-3.5" /> Terminal
                </span>
                <pre className="min-h-0 flex-1 overflow-auto px-3 py-1 font-mono text-xs leading-5 text-muted-foreground">{`$ pnpm build\n✓ 214 modules transformed\n✓ built in 2.41s`}</pre>
              </div>
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>
      </Variant>
    </div>
  );
}

// ---------------------------------------------------------------- direction

const COPY = {
  ltr: {
    lang: "en",
    title: "Lofoten",
    place: "Nordland, Norway",
    body: "Granite peaks straight out of the sea, red fishing cabins on stilts, and a sun that stays up all of June.",
    alt: "A river winding through a green valley",
    tabs: ["Overview", "Photos", "Reviews"],
    crumbs: ["Home", "Norway", "Lofoten"],
    prev: "Previous",
    nextLabel: "Next",
    q: "When should I go?",
    a: "June and July for the midnight sun, February and March for the northern lights.",
  },
  rtl: {
    lang: "ar",
    title: "لوفوتين",
    place: "نوردلاند، النرويج",
    body: "قمم من الغرانيت ترتفع من البحر مباشرة، وأكواخ صيد حمراء على ركائز خشبية، وشمس لا تغيب طوال شهر يونيو.",
    alt: "نهر يتعرج عبر وادٍ أخضر",
    tabs: ["نظرة عامة", "الصور", "التقييمات"],
    crumbs: ["الرئيسية", "النرويج", "لوفوتين"],
    prev: "السابق",
    nextLabel: "التالي",
    q: "متى أذهب؟",
    a: "في يونيو ويوليو لشمس منتصف الليل، وفي فبراير ومارس للشفق القطبي.",
  },
};

function DirectionDemo() {
  const [dir, setDir] = useState<Dir>("rtl");
  const [page, setPage] = useState(2);
  const t = COPY[dir];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-fit">
          <Segmented value={dir === "ltr" ? "LTR" : "RTL"} options={["LTR", "RTL"] as const} onChange={(v) => setDir(v === "LTR" ? "ltr" : "rtl")} />
        </div>
        <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Languages className="size-4" /> {dir === "rtl" ? "Arabic, right to left" : "English, left to right"}
        </span>
      </div>
      <DirectionProvider dir={dir} lang={t.lang}>
        <div className="grid gap-6 rounded-lg bg-background p-4 sm:p-6 md:grid-cols-2">
          <Card className="w-full max-w-80 justify-self-center">
            <CardImage src={photo(1015, 640, 427)} alt={t.alt} />
            <CardHeader>
              <CardTitle>{t.title}</CardTitle>
              <CardDescription location>{t.place}</CardDescription>
            </CardHeader>
            <CardContent>{t.body}</CardContent>
          </Card>
          <div className="flex min-w-0 flex-col gap-5">
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  <BreadcrumbLink href="#kobra-direction">{t.crumbs[0]}</BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbLink href="#kobra-direction">{t.crumbs[1]}</BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>{t.crumbs[2]}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
            <Tabs defaultValue="0" icons="active">
              <TabsList>
                {t.tabs.map((label, i) => (
                  <TabsTrigger key={i} value={String(i)} icon={[<LayoutGrid key="a" />, <Folder key="b" />, <Activity key="c" />][i]}>
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <Accordion variant="secondary" defaultValue={["q"]}>
              <AccordionItem value="q">
                <AccordionTrigger>{t.q}</AccordionTrigger>
                <AccordionContent>{t.a}</AccordionContent>
              </AccordionItem>
            </Accordion>
            <Pagination className="justify-start">
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious render={<button type="button" />} onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
                    {t.prev}
                  </PaginationPrevious>
                </PaginationItem>
                {[1, 2, 3].map((p) => (
                  <PaginationItem key={p}>
                    <PaginationLink render={<button type="button" />} isActive={p === page} onClick={() => setPage(p)}>
                      {p}
                    </PaginationLink>
                  </PaginationItem>
                ))}
                <PaginationItem>
                  <PaginationNext render={<button type="button" />} onClick={() => setPage((p) => Math.min(3, p + 1))} disabled={page === 3}>
                    {t.nextLabel}
                  </PaginationNext>
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          </div>
        </div>
      </DirectionProvider>
    </div>
  );
}

// ---------------------------------------------------------------- tabs

const TABS = [
  { value: "overview", label: "Overview", icon: <LayoutGrid />, body: "Three projects, two deploys today, nothing failing." },
  { value: "projects", label: "Projects", icon: <Folder />, body: "shipwith-web, shipwith-api and docs. The web app deployed 12 minutes ago." },
  { value: "integrations", label: "Integrations", icon: <Blocks />, body: "GitHub, Supabase and Slack are connected. Linear is waiting for approval." },
  { value: "activity", label: "Activity", icon: <Activity />, body: "Maya merged PR 412. Leo opened a preview for the pricing page." },
  { value: "domains", label: "Domains", icon: <Globe />, body: "app.shipwith.si is verified. docs.shipwith.si needs a CNAME." },
  { value: "settings", label: "Settings", icon: <Settings />, body: "Workspace settings.", disabled: true },
];

function TabsDemo() {
  const [indicator, setIndicator] = useState<"Pill" | "Underline">("Pill");
  const [flat, setFlat] = useState(false);
  const [icons, setIcons] = useState<"None" | "Active" | "All">("Active");
  const props = { indicator: indicator === "Pill" ? ("pill" as const) : ("underline" as const), flat, icons: icons.toLowerCase() as "none" | "active" | "all" };
  const list = (
    <TabsList>
      {TABS.map((t) => (
        <TabsTrigger key={t.value} value={t.value} icon={t.icon} disabled={t.disabled}>
          {t.label}
        </TabsTrigger>
      ))}
    </TabsList>
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="w-fit">
          <Segmented value={indicator} options={["Pill", "Underline"] as const} onChange={setIndicator} />
        </div>
        <div className="w-fit">
          <Segmented value={icons} options={["None", "Active", "All"] as const} onChange={setIcons} />
        </div>
        <Toggle label="Flat" checked={flat} onChange={setFlat} />
      </div>
      <Stage minHeight={180} className="flex-col items-stretch gap-8">
        <Tabs defaultValue="overview" {...props} className="items-center">
          {list}
          {TABS.map((t) => (
            <TabsContent key={t.value} value={t.value} className="max-w-md text-center text-sm text-muted-foreground">
              {t.body}
            </TabsContent>
          ))}
        </Tabs>
      </Stage>
      <Variants>
        <Variant label="Narrow container: scrolls, edges fade">
          <div className="w-full max-w-64">
            <Tabs defaultValue="activity" {...props}>
              {list}
            </Tabs>
          </div>
        </Variant>
        <Variant label="All tabs disabled">
          <Tabs defaultValue="overview" {...props} disabled>
            <TabsList>
              {TABS.slice(0, 3).map((t) => (
                <TabsTrigger key={t.value} value={t.value} icon={t.icon}>
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </Variant>
      </Variants>
    </div>
  );
}

// ---------------------------------------------------------------- breadcrumb

function BreadcrumbDemo() {
  const [kind, setKind] = useState<"Chevron" | "Slash">("Chevron");
  const separator = kind === "Chevron" ? ("chevron" as const) : ("slash" as const);
  return (
    <div className="space-y-5">
      <div className="w-fit">
        <Segmented value={kind} options={["Chevron", "Slash"] as const} onChange={setKind} />
      </div>
      <Variants cols={1}>
        <Variant label="Collapsed pages in a menu">
          <Breadcrumb separator={separator}>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink href="#kobra-breadcrumb">Home</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbEllipsis
                  items={[
                    { label: "Documentation", href: "#kobra-breadcrumb" },
                    { label: "Themes", href: "#kobra-breadcrumb" },
                    { label: "GitHub", href: "#kobra-breadcrumb" },
                  ]}
                />
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink href="#kobra-breadcrumb">Components</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>Breadcrumb</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </Variant>
        <Variant label="Long trail: collapses on phones, the last page truncates">
          <Breadcrumb separator={separator} className="min-w-0">
            <BreadcrumbList className="flex-nowrap">
              <BreadcrumbItem className="shrink-0">
                <BreadcrumbLink href="#kobra-breadcrumb">acme</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem className="sm:hidden">
                <BreadcrumbEllipsis
                  items={[
                    { label: "Projects", href: "#kobra-breadcrumb" },
                    { label: "shipwith-web", href: "#kobra-breadcrumb" },
                    { label: "Deployments", href: "#kobra-breadcrumb" },
                  ]}
                />
              </BreadcrumbItem>
              <BreadcrumbSeparator className="sm:hidden" />
              {["Projects", "shipwith-web", "Deployments"].map((c) => (
                <Fragment key={c}>
                  <BreadcrumbItem className="shrink-0 max-sm:hidden">
                    <BreadcrumbLink href="#kobra-breadcrumb">{c}</BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator className="max-sm:hidden" />
                </Fragment>
              ))}
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="max-w-56">dpl_8f2c41e9 · Fix the pricing table on narrow screens</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </Variant>
      </Variants>
    </div>
  );
}

// ---------------------------------------------------------------- pagination

function PagedNav({ total, start = 1, compact = false }: { total: number; start?: number; compact?: boolean }) {
  const [page, setPage] = useState(start);
  const go = (p: number) => setPage(Math.min(total, Math.max(1, p)));
  const btn = <button type="button" />;
  return (
    <Pagination className="justify-start">
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious render={btn} onClick={() => go(page - 1)} disabled={page === 1} />
        </PaginationItem>
        {paginationRange(page, total).map((it, i) => (
          <PaginationItem key={`${it}-${i}`} className={cn(compact ? "hidden" : "max-sm:hidden")}>
            {it === "ellipsis" ? (
              <PaginationEllipsis />
            ) : (
              <PaginationLink render={btn} isActive={it === page} onClick={() => go(it)} aria-label={`Page ${it}`}>
                {it}
              </PaginationLink>
            )}
          </PaginationItem>
        ))}
        <PaginationItem className={cn(compact ? "" : "sm:hidden")}>
          <span aria-live="polite" className="px-2 text-sm text-muted-foreground tabular-nums">
            Page <span className="text-foreground">{page}</span> of {total}
          </span>
        </PaginationItem>
        <PaginationItem>
          <PaginationNext render={btn} onClick={() => go(page + 1)} disabled={page === total} />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}

// ---------------------------------------------------------------- sidebar

const TEAMS = [
  { name: "Acme", plan: "Teams", letter: "A" },
  { name: "Northwind", plan: "Pro", letter: "N" },
  { name: "Personal", plan: "Hobby", letter: "P" },
];

function TeamTile({ letter }: { letter: string }) {
  return <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground">{letter}</span>;
}

function TeamSwitcher() {
  const { animations, isMobile } = useSidebar();
  const { iconOnly, side } = useSidebarConfig();
  const [team, setTeam] = useState(TEAMS[0]!);
  const animated = animations.teamSwitch;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <SidebarMenuButton size="lg" tooltip={team.name} className="px-1 data-[state=open]:bg-accent" icon={() => <TeamTile letter={team.letter} />}>
          <span className="flex min-w-0 items-center gap-2">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                key={team.name}
                className="truncate font-medium text-foreground"
                initial={animated ? { opacity: 0, y: 6, filter: "blur(2px)" } : false}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={animated ? { opacity: 0, y: -6, filter: "blur(2px)" } : { opacity: 0, transition: { duration: 0 } }}
                transition={{ duration: DUR.base, ease: EASE }}
              >
                {team.name}
              </motion.span>
            </AnimatePresence>
            <Badge size="sm">{team.plan}</Badge>
            <ChevronsUpDown className="ms-auto size-3.5 shrink-0 text-muted-foreground" />
          </span>
        </SidebarMenuButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side={iconOnly && !isMobile ? (side === "left" ? "right" : "left") : "bottom"}
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className={cn(menuSurfaceClass, "w-56 origin-(--radix-dropdown-menu-content-transform-origin)", !animated && "data-[state=closed]:animate-none data-[state=open]:animate-none")}
        >
          <DropdownMenu.Label className="px-2 pt-1.5 pb-1 text-xs text-muted-foreground">Teams</DropdownMenu.Label>
          {TEAMS.map((t, i) => (
            <DropdownMenu.Item key={t.name} className={menuItemClass} onSelect={() => setTeam(t)} data-sound="select">
              <TeamTile letter={t.letter} />
              <span className="flex-1 truncate">{t.name}</span>
              {t.name === team.name ? <Check weight="bold" className="size-3.5 text-foreground" /> : <span className="text-xs text-tertiary">{sc(String(i + 1))}</span>}
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-border" />
          <DropdownMenu.Item className={menuItemClass}>
            <span className="flex size-6 items-center justify-center rounded-md ring-1 ring-border">
              <Plus className="size-3.5" />
            </span>
            Add team
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const NAV_MAIN = [
  { label: "Overview", icon: House },
  { label: "Projects", icon: Folder },
  { label: "Deployments", icon: Rocket, badge: "3" },
  { label: "Activity", icon: Activity },
];
const NAV_GROUPS = [
  {
    label: "Observability",
    items: [
      { label: "Analytics", icon: ChartLine },
      { label: "Speed Insights", icon: Gauge },
      { label: "Logs", icon: Rows },
      { label: "Alerts", icon: Bell, badge: "2" },
    ],
  },
  {
    label: "Infrastructure",
    items: [
      { label: "Storage", icon: Database },
      { label: "Functions", icon: Code },
      { label: "Firewall", icon: ShieldCheck },
    ],
  },
];

type Show = { separators: boolean; badges: boolean; filledIcons: boolean; activeLine: boolean; footer: boolean };

function SidebarDemo() {
  const [collapsed, setCollapsed] = useState(false);
  const [collapsible, setCollapsible] = useState<"icon" | "offcanvas" | "none">("icon");
  const [variant, setVariant] = useState<"sidebar" | "floating" | "inset">("sidebar");
  const [layout, setLayout] = useState<"single" | "double">("single");
  const [side, setSide] = useState<"left" | "right">("left");
  const [resizable, setResizable] = useState(true);
  const [minW, setMinW] = useState(200);
  const [maxW, setMaxW] = useState(360);
  const [sections, setSections] = useState<"grouped" | "collapsible" | "off">("grouped");
  const [show, setShow] = useState<Show>({ separators: true, badges: true, filledIcons: true, activeLine: true, footer: true });
  const [anim, setAnim] = useState<SidebarAnimations>({ collapse: true, highlight: true, activeLine: true, press: true, tooltips: true, folding: true, teamSwitch: true });
  const [active, setActive] = useState("Overview");

  const item = (it: { label: string; icon: typeof House; badge?: string }) => (
    <SidebarMenuItem key={it.label}>
      <SidebarMenuButton icon={it.icon} isActive={active === it.label} onClick={() => setActive(it.label)}>
        {it.label}
      </SidebarMenuButton>
      {show.badges && it.badge && <SidebarMenuBadge>{it.badge}</SidebarMenuBadge>}
    </SidebarMenuItem>
  );

  const rail = (
    <>
      {[
        { label: "Home", icon: House },
        { label: "Search", icon: Search },
        { label: "Inbox", icon: Inbox },
        { label: "Share", icon: Share },
      ].map((r, i) => (
        <button
          key={r.label}
          type="button"
          aria-label={r.label}
          title={r.label}
          className={cn(
            "flex size-8 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30",
            i === 0 && "bg-accent text-foreground",
          )}
        >
          <r.icon weight={i === 0 && show.filledIcons ? "fill" : "regular"} className="size-4" />
        </button>
      ))}
    </>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_15rem]">
      <SidebarProvider
        open={!collapsed}
        onOpenChange={(o) => setCollapsed(!o)}
        resizable={resizable}
        minWidth={minW}
        maxWidth={Math.max(minW, maxW)}
        defaultWidth={240}
        animations={anim}
        className="h-[520px] rounded-xl ring-1 ring-border"
      >
        <Sidebar side={side} variant={variant} collapsible={collapsible} sections={sections} activeLine={show.activeLine} filledIcons={show.filledIcons} rail={layout === "double" ? rail : undefined} label="Acme">
          <SidebarHeader>
            <SidebarMenu>
              <SidebarMenuItem>
                <TeamSwitcher />
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>
          {show.separators && <SidebarSeparator />}
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>{NAV_MAIN.map(item)}</SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            {NAV_GROUPS.map((g) => (
              <Fragment key={g.label}>
                {show.separators && <SidebarSeparator />}
                <SidebarGroup>
                  <SidebarGroupLabel>{g.label}</SidebarGroupLabel>
                  <SidebarGroupContent>
                    <SidebarMenu>{g.items.map(item)}</SidebarMenu>
                  </SidebarGroupContent>
                </SidebarGroup>
              </Fragment>
            ))}
          </SidebarContent>
          {show.footer && (
            <>
              {show.separators && <SidebarSeparator />}
              <SidebarFooter>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton size="lg" className="px-1" tooltip={PEOPLE[0]!.name} icon={() => <img src={PEOPLE[0]!.photo} alt="" className="size-6 shrink-0 rounded-full object-cover" />}>
                      <span className="flex min-w-0 flex-col leading-tight">
                        <span className="truncate font-medium text-foreground">{PEOPLE[0]!.name}</span>
                        <span className="truncate text-xs text-muted-foreground">maya@acme.dev</span>
                      </span>
                    </SidebarMenuButton>
                    <SidebarMenuAction aria-label="Sign out" className="top-3">
                      <LogOut className="rtl:-scale-x-100" />
                    </SidebarMenuAction>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarFooter>
            </>
          )}
        </Sidebar>
        <SidebarInset>
          <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border-faint px-3">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-4" />
            <span className="min-w-0 truncate text-sm">
              <span className="text-muted-foreground">Acme / </span>
              <span className="font-medium">{active}</span>
            </span>
            <span className="ms-auto hidden items-center gap-1 text-xs text-tertiary sm:flex">
              <Kbd>{MOD_KEY}</Kbd>
              <Kbd>B</Kbd>
            </span>
          </header>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            <h4 className="text-lg font-medium">{active}</h4>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {["Requests", "Errors", "p95"].map((m, i) => (
                <div key={m} className={cn("rounded-xl bg-card p-3 ring-1 ring-border-faint", i === 2 && "max-sm:hidden")}>
                  <p className="text-xs text-muted-foreground">{m}</p>
                  <p className="mt-1 font-mono text-lg tabular-nums">{["48.2k", "0.04%", "182ms"][i]}</p>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              {["shipwith-web", "shipwith-api", "docs"].map((p, i) => (
                <div key={p} className="flex items-center justify-between gap-3 rounded-lg bg-card px-3 py-2.5 text-sm ring-1 ring-border-faint">
                  <span className="truncate font-mono text-[13px]">{p}</span>
                  <Badge tone={i === 1 ? "warning" : "success"} size="sm">
                    {i === 1 ? "Building" : "Ready"}
                  </Badge>
                </div>
              ))}
            </div>
            <p className="text-[13px] text-muted-foreground">Press {MOD_KEY === "⌘" ? "⌘B" : "Ctrl+B"} to toggle the sidebar. Below 640px wide this frame turns it into a drawer.</p>
          </div>
        </SidebarInset>
      </SidebarProvider>

      <div className="space-y-3 rounded-xl bg-background p-4 ring-1 ring-border-faint lg:max-h-[520px] lg:overflow-y-auto">
        <Toggle label="Collapsed" checked={collapsed} onChange={setCollapsed} />
        <Pick label="Collapsible" value={collapsible} options={["icon", "offcanvas", "none"] as const} onChange={setCollapsible} />
        <Pick label="Variant" value={variant} options={["sidebar", "floating", "inset"] as const} onChange={setVariant} />
        <Pick label="Layout" value={layout} options={["single", "double"] as const} onChange={setLayout} />
        <Pick label="Side" value={side} options={["left", "right"] as const} onChange={setSide} />
        <Toggle label="Resizable" checked={resizable} onChange={setResizable} />
        {resizable && (
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["Min width", minW, setMinW],
                ["Max width", maxW, setMaxW],
              ] as const
            ).map(([label, value, set]) => (
              <label key={label} className="flex flex-col gap-1 text-[13px] text-muted-foreground">
                {label}
                <span className="flex h-8 items-center rounded-lg bg-background px-2 ring-1 ring-border focus-within:ring-strong">
                  <input
                    type="number"
                    min={160}
                    max={480}
                    step={10}
                    value={value}
                    onChange={(e) => set(Math.min(480, Math.max(160, Number(e.target.value) || 160)))}
                    className="w-full min-w-0 bg-transparent text-foreground tabular-nums outline-none"
                  />
                  <span className="text-xs text-tertiary">px</span>
                </span>
              </label>
            ))}
          </div>
        )}
        <Pick label="Sections" value={sections} options={["grouped", "collapsible", "off"] as const} onChange={setSections} />
        <div className="space-y-1.5">
          <p className="text-[13px] text-muted-foreground">Show</p>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(show) as (keyof Show)[]).map((k) => (
              <Flag key={k} label={{ separators: "Separators", badges: "Badges", filledIcons: "Filled icons", activeLine: "Active line", footer: "Footer" }[k]} on={show[k]} onChange={(v) => setShow((s) => ({ ...s, [k]: v }))} />
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <p className="text-[13px] text-muted-foreground">Animation</p>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(anim) as (keyof SidebarAnimations)[]).map((k) => (
              <Flag
                key={k}
                label={{ collapse: "Collapse", highlight: "Highlight", activeLine: "Active line", press: "Press", tooltips: "Tooltips", folding: "Folding", teamSwitch: "Team switch" }[k]}
                on={anim[k]}
                onChange={(v) => setAnim((a) => ({ ...a, [k]: v }))}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- menubar

function MenubarDemo() {
  const [bookmarks, setBookmarks] = useState(true);
  const [urls, setUrls] = useState(false);
  const [zoom, setZoom] = useState("100");
  const [profile, setProfile] = useState(PEOPLE[0]!.name);
  const [last, setLast] = useState("Nothing yet");
  const act = (what: string) => () => setLast(what);
  return (
    <Stage minHeight={260} className="flex-col items-center justify-start gap-4 pt-10">
      <Menubar>
        <MenubarMenu>
          <MenubarTrigger>File</MenubarTrigger>
          <MenubarContent>
            <MenubarLabel>Document</MenubarLabel>
            <MenubarItem onSelect={act("New tab")}>
              New tab <MenubarShortcut>{sc("T")}</MenubarShortcut>
            </MenubarItem>
            <MenubarItem onSelect={act("New window")}>
              New window <MenubarShortcut>{sc("N")}</MenubarShortcut>
            </MenubarItem>
            <MenubarItem disabled>New incognito window</MenubarItem>
            <MenubarSeparator />
            <MenubarSub>
              <MenubarSubTrigger>
                <Share /> Share
              </MenubarSubTrigger>
              <MenubarSubContent>
                <MenubarItem onSelect={act("Copied link")}>Copy link</MenubarItem>
                <MenubarItem onSelect={act("Shared by email")}>Email link</MenubarItem>
                <MenubarItem onSelect={act("Sent to Slack")}>Send to Slack</MenubarItem>
              </MenubarSubContent>
            </MenubarSub>
            <MenubarSeparator />
            <MenubarItem onSelect={act("Print")}>
              Print… <MenubarShortcut>{sc("P")}</MenubarShortcut>
            </MenubarItem>
            <MenubarSeparator />
            <MenubarItem variant="destructive" onSelect={act("Moved to trash")}>
              <Trash2 /> Move to trash <MenubarShortcut className="text-destructive/70">{sc("⌫")}</MenubarShortcut>
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Edit</MenubarTrigger>
          <MenubarContent>
            <MenubarItem onSelect={act("Undo")}>
              Undo <MenubarShortcut>{sc("Z")}</MenubarShortcut>
            </MenubarItem>
            <MenubarItem onSelect={act("Redo")}>
              Redo <MenubarShortcut>{sc("Z", true)}</MenubarShortcut>
            </MenubarItem>
            <MenubarSeparator />
            <MenubarSub>
              <MenubarSubTrigger>
                <Search /> Find
              </MenubarSubTrigger>
              <MenubarSubContent>
                <MenubarItem onSelect={act("Search the web")}>Search the web</MenubarItem>
                <MenubarSeparator />
                <MenubarItem onSelect={act("Find")}>
                  Find… <MenubarShortcut>{sc("F")}</MenubarShortcut>
                </MenubarItem>
                <MenubarItem onSelect={act("Find next")}>Find next</MenubarItem>
                <MenubarItem onSelect={act("Find previous")}>Find previous</MenubarItem>
              </MenubarSubContent>
            </MenubarSub>
            <MenubarSeparator />
            <MenubarGroup>
              <MenubarItem onSelect={act("Cut")}>Cut</MenubarItem>
              <MenubarItem onSelect={act("Copy")}>Copy</MenubarItem>
              <MenubarItem onSelect={act("Paste")}>Paste</MenubarItem>
            </MenubarGroup>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>View</MenubarTrigger>
          <MenubarContent>
            <MenubarCheckboxItem checked={bookmarks} onCheckedChange={setBookmarks}>
              Bookmarks bar
            </MenubarCheckboxItem>
            <MenubarCheckboxItem checked={urls} onCheckedChange={setUrls}>
              Full URLs
            </MenubarCheckboxItem>
            <MenubarSeparator />
            <MenubarLabel inset>Zoom</MenubarLabel>
            <MenubarRadioGroup value={zoom} onValueChange={setZoom}>
              {["75", "100", "125"].map((z) => (
                <MenubarRadioItem key={z} value={z}>
                  {z}%
                </MenubarRadioItem>
              ))}
            </MenubarRadioGroup>
            <MenubarSeparator />
            <MenubarItem inset onSelect={act("Reload")}>
              Reload <MenubarShortcut>{sc("R")}</MenubarShortcut>
            </MenubarItem>
            <MenubarItem inset disabled>
              Force reload <MenubarShortcut>{sc("R", true)}</MenubarShortcut>
            </MenubarItem>
            <MenubarSeparator />
            <MenubarItem inset onSelect={act("Full screen")}>
              Toggle full screen
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Profiles</MenubarTrigger>
          <MenubarContent>
            <MenubarRadioGroup value={profile} onValueChange={setProfile}>
              {PEOPLE.slice(0, 3).map((p) => (
                <MenubarRadioItem key={p.name} value={p.name}>
                  {p.name}
                </MenubarRadioItem>
              ))}
            </MenubarRadioGroup>
            <MenubarSeparator />
            <MenubarItem inset onSelect={act("Edit profile")}>
              Edit…
            </MenubarItem>
            <MenubarItem inset onSelect={act("Add profile")}>
              Add profile…
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger>Help</MenubarTrigger>
          <MenubarContent>
            <MenubarItem onSelect={act("Docs")}>Documentation</MenubarItem>
            <MenubarItem onSelect={act("Shortcuts")}>
              Keyboard shortcuts <MenubarShortcut>{sc("/")}</MenubarShortcut>
            </MenubarItem>
            <MenubarSeparator />
            <MenubarItem onSelect={act("Report")}>Report an issue</MenubarItem>
          </MenubarContent>
        </MenubarMenu>
      </Menubar>
      <p aria-live="polite" className="max-w-full text-center text-xs text-muted-foreground">
        Zoom {zoom}% · bookmarks bar {bookmarks ? "on" : "off"} · full URLs {urls ? "on" : "off"} · {profile} · last: {last}
      </p>
    </Stage>
  );
}

// ---------------------------------------------------------------- demos

export const demos: KobraDemo[] = [
  {
    slug: "card",
    name: "Card",
    category: "Layout",
    description: "A surface grouping related content.",
    differences: "Hairline ring on our card tone instead of Kobra's raised shadow. Adds CardAction, a `location` / `icon` meta row on CardDescription and a toned footer strip.",
    render: () => <CardDemo />,
  },
  {
    slug: "accordion",
    name: "Accordion",
    category: "Layout",
    description: "Vertically stacked disclosure sections.",
    differences: "Built on Radix Accordion instead of Base UI; the value is still an array of open items. `multiple` switches to several-open. The chevron-to-× morph animates SVG path data with motion, so it works in Safari too.",
    render: () => <AccordionDemo />,
  },
  {
    slug: "collapsible",
    name: "Collapsible",
    category: "Layout",
    description: "An expandable content region.",
    differences: "Radix Collapsible (open / defaultOpen / onOpenChange) instead of Base UI's value props. Rows inside fade in with a stagger via data-collapsible-row.",
    render: () => (
      <Variants>
        <Variant label="Order details">
          <Stage minHeight={300} className="items-start">
            <OrderCard />
          </Stage>
        </Variant>
        <Variant label="Disabled">
          <Stage minHeight={300} className="items-start">
            <OrderCard disabled />
          </Stage>
        </Variant>
      </Variants>
    ),
  },
  {
    slug: "aspect-ratio",
    name: "Aspect Ratio",
    category: "Layout",
    description: "Keeps content within a fixed ratio.",
    differences: "Uses CSS aspect-ratio (animated between ratios) instead of the padding trick; the ratio picker is a Radix toggle group with arrow-key support.",
    render: () => (
      <Stage minHeight={460}>
        <AspectRatioDemo />
      </Stage>
    ),
  },
  {
    slug: "logo-carousel",
    name: "Logo Carousel",
    category: "Layout",
    description: "A wall of logos, shown a few at a time.",
    differences: "Shows our real integration marks (never recoloured, dimmed with opacity) with their names from `sm` up; Kobra shows wordmarks. Pauses on hover, focus and offscreen; static under reduced motion.",
    render: () => (
      <Variants cols={1}>
        <Variant label="Four at a time">
          <Stage minHeight={120}>
            <Logos slots={4} />
          </Stage>
        </Variant>
        <Variant label="Two at a time, slower">
          <Stage minHeight={100}>
            <Logos slots={2} interval={4000} />
          </Stage>
        </Variant>
      </Variants>
    ),
  },
  {
    slug: "separator",
    name: "Separator",
    category: "Layout",
    description: "A visual divider between content.",
    differences: "Radix Separator. Adds a `label` variant (centred text between two rules).",
    render: () => (
      <Variants>
        <Variant label="Horizontal">
          <div className="w-72 max-w-full">
            <p className="text-sm font-medium">shipwith design system</p>
            <Separator className="my-4" />
            <p className="text-sm text-muted-foreground">
              Built by{" "}
              <a href="#kobra-separator" className="underline decoration-strong underline-offset-[3px] hover:text-foreground">
                the shipwith team
              </a>
            </p>
          </div>
        </Variant>
        <Variant label="Vertical, semantic">
          <div className="flex h-5 items-center gap-3 text-sm">
            <span>Docs</span>
            <Separator orientation="vertical" decorative={false} />
            <span>Changelog</span>
            <Separator orientation="vertical" decorative={false} />
            <span>Status</span>
          </div>
        </Variant>
        <Variant label="With a label">
          <div className="w-72 max-w-full space-y-4">
            <Separator label="or" />
            <Separator label="Today" decorative={false} />
          </div>
        </Variant>
        <Variant label="Long label truncates">
          <div className="w-72 max-w-full">
            <Separator label="Everything that happened while you were away this weekend" />
          </div>
        </Variant>
      </Variants>
    ),
  },
  {
    slug: "scroll-area",
    name: "Scroll Area",
    category: "Layout",
    description: "A custom cross-browser scroll container.",
    differences: "Radix ScrollArea. Adds `orientation` (vertical, horizontal, both) and `fade`, which masks only the edges with content past them. The viewport is focusable for keyboard scrolling.",
    render: () => <ScrollAreaDemo />,
  },
  {
    slug: "resizable",
    name: "Resizable",
    category: "Layout",
    description: "Panels separated by a draggable handle.",
    differences: "Our own panel engine instead of react-resizable-panels: same parts and props (defaultSize, minSize, maxSize, collapsible), plus `snap`, a controlled `layout`, double-click to reset and RTL-aware keys. Panels must be direct children of the group.",
    render: () => <ResizableDemo />,
  },
  {
    slug: "direction",
    name: "Direction",
    category: "Layout",
    description: "Turns every component right to left, for Arabic and other RTL scripts.",
    differences: "Wraps Radix's Direction provider (Base UI's in Kobra) and sets dir/lang on a display: contents wrapper. Our components use logical properties, so tabs, breadcrumbs, pagination and accordions flip; arrows mirror.",
    render: () => <DirectionDemo />,
  },
  {
    slug: "tabs",
    name: "Tabs",
    category: "Navigation",
    description: "Layered content selected by tab.",
    differences: "Radix Tabs. The pill indicator is our raised paper face on the tone track; underline uses ink. Overflowing lists scroll with faded edges and keep the active tab in view.",
    render: () => <TabsDemo />,
  },
  {
    slug: "breadcrumb",
    name: "Breadcrumb",
    category: "Navigation",
    description: "A hierarchical navigation trail.",
    differences: "The separator style is set once on Breadcrumb. BreadcrumbEllipsis takes `items` and opens a Radix dropdown of the collapsed pages.",
    render: () => <BreadcrumbDemo />,
  },
  {
    slug: "pagination",
    name: "Pagination",
    category: "Navigation",
    description: "Controls for moving through pages.",
    differences: "Adds paginationRange() for the first / window / last layout, a sliding raised face on the current page, and `disabled` ends. On phones the demo swaps the numbers for “Page n of N”.",
    render: () => (
      <Variants cols={1}>
        <Variant label="20 pages (compact on phones)">
          <PagedNav total={20} start={4} />
        </Variant>
        <Variant label="5 pages, no gaps">
          <PagedNav total={5} start={1} />
        </Variant>
        <Variant label="Compact">
          <PagedNav total={48} start={12} compact />
        </Variant>
      </Variants>
    ),
  },
  {
    slug: "sidebar",
    name: "Sidebar",
    category: "Navigation",
    description: "A composable application sidebar.",
    differences:
      "Kobra shows it on a separate preview page; ours runs inline in a 520px frame. The provider measures its own width, so the phone drawer works inside any container. Sides are logical (mirror in RTL). Collapsed tooltips are one label that glides between items.",
    render: () => <SidebarDemo />,
  },
  {
    slug: "menubar",
    name: "Menubar",
    category: "Navigation",
    description: "A persistent horizontal application menu.",
    differences: "Radix Menubar instead of Base UI. Shortcuts show ⌘ on Apple devices and Ctrl elsewhere.",
    render: () => <MenubarDemo />,
  },
];
