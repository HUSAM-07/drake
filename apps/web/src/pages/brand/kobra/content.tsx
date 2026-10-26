// Kobra demos for /brand: see _demo.tsx. The content group: avatar, badge, marker, kbd, lightbox,
// qr-code, advertisement.
import { useEffect, useState, type ReactNode } from "react";
import { ArrowUpRight, Check, CheckCircle2, ChevronDown, Clock, GitCommit, Rocket, Sparkle, Storefront, Terminal, User, XCircle } from "@/components/icons-kobra";
import { Logo, Segmented } from "@/components/ui";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Advertisement, type Ad } from "@/components/kobra/advertisement";
import { Avatar, AvatarBadge, AvatarFallback, AvatarGroup, AvatarGroupCount, AvatarImage, AvatarProvider, type AvatarShape, type AvatarSize, type AvatarStatus } from "@/components/kobra/avatar";
import { Badge, BadgeDismiss, type BadgeTone } from "@/components/kobra/badge";
import { Button } from "@/components/kobra/button";
import { Kbd, KbdGroup, MOD_KEY, Shortcut } from "@/components/kobra/kbd";
import { Lightbox, type LightboxImage } from "@/components/kobra/lightbox";
import { Marker, MarkerContent, MarkerIcon, MarkerIndicator, type MarkerStatus } from "@/components/kobra/marker";
import { QrCode } from "@/components/kobra/qr-code";
import { cn } from "@/lib/utils";
import { PEOPLE, Stage, Variant, Variants, photo, type KobraDemo } from "./_demo";

/** A small labelled control row above a demo. */
function Controls({ children }: { children: ReactNode }) {
  return <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-3">{children}</div>;
}
function Control({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="font-mono text-[11px] tracking-wide text-tertiary uppercase">{label}</span>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- avatar

const SIZES: AvatarSize[] = ["xs", "sm", "md", "lg", "xl"];

function AvatarDemo() {
  const [size, setSize] = useState<AvatarSize>("lg");
  const [shape, setShape] = useState<AvatarShape>("circle");
  const [reload, setReload] = useState(0);
  return (
    <>
      <Controls>
        <Control label="Size">
          <Segmented value={size} options={SIZES} onChange={setSize} />
        </Control>
        <Control label="Shape">
          <Segmented value={shape} options={["circle", "square"] as const} onChange={setShape} />
        </Control>
      </Controls>
      <AvatarProvider size={size} shape={shape}>
        <Variants cols={3}>
          <Variant label="Group (hover or tab to spread)">
            <AvatarGroup>
              {PEOPLE.slice(0, 5).map((p) => (
                <Avatar key={p.name} name={p.name} tooltip>
                  <AvatarImage src={p.photo} />
                  <AvatarFallback />
                </Avatar>
              ))}
            </AvatarGroup>
          </Variant>
          <Variant label="Initials + count">
            <AvatarGroup>
              {["Ana Ortiz", "Mo Rahman", "June Lee", "Eli Kim", "Dev Varma", "Noor Baig"].map((n) => (
                <Avatar key={n} name={n}>
                  <AvatarFallback />
                </Avatar>
              ))}
              <AvatarGroupCount>+2</AvatarGroupCount>
            </AvatarGroup>
          </Variant>
          <Variant label="max={3}">
            <AvatarGroup max={3}>
              {PEOPLE.map((p) => (
                <Avatar key={p.name} name={p.name} tooltip>
                  <AvatarImage src={p.photo} />
                  <AvatarFallback />
                </Avatar>
              ))}
            </AvatarGroup>
          </Variant>
          <Variant label="Status">
            {(["online", "busy", "away", "offline"] as AvatarStatus[]).map((s, i) => (
              <Avatar key={s} name={PEOPLE[i].name} tooltip>
                <AvatarImage src={PEOPLE[i].photo} />
                <AvatarFallback />
                <AvatarBadge status={s} />
              </Avatar>
            ))}
          </Variant>
          <Variant label="Icon badge">
            <Avatar name={PEOPLE[5].name}>
              <AvatarImage src={PEOPLE[5].photo} />
              <AvatarFallback />
              <AvatarBadge aria-label="Verified">
                <Check weight="bold" />
              </AvatarBadge>
            </Avatar>
          </Variant>
          <Variant label="Loading → photo">
            <Avatar name={PEOPLE[6].name}>
              <AvatarImage key={reload} src={`${PEOPLE[6].photo}?v=${reload}`} />
              <AvatarFallback className="k-shimmer text-transparent" />
            </Avatar>
            <Button size="xs" variant="outline" onClick={() => setReload((n) => n + 1)}>
              Reload
            </Button>
          </Variant>
          <Variant label="Broken image → initials">
            <Avatar name="Rafael Quintero">
              <AvatarImage src="data:image/png;base64,broken" />
              <AvatarFallback />
            </Avatar>
          </Variant>
          <Variant label="No name → icon">
            <Avatar>
              <AvatarFallback>
                <User weight="fill" />
              </AvatarFallback>
            </Avatar>
          </Variant>
          <Variant label="Long name (tooltip)">
            <Avatar name="Maximiliana Wolfeschlegelsteinhausen-Bergerdorff" tooltip>
              <AvatarFallback />
            </Avatar>
          </Variant>
        </Variants>
      </AvatarProvider>
      <div className="mt-6">
        <Variant label="Every size">
          {SIZES.map((s) => (
            <Avatar key={s} size={s} shape={shape} name={PEOPLE[0].name}>
              <AvatarImage src={PEOPLE[0].photo} />
              <AvatarFallback />
              <AvatarBadge status="online" />
            </Avatar>
          ))}
        </Variant>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- badge

const TONES: BadgeTone[] = ["neutral", "info", "success", "warning", "destructive", "brand", "solid", "outline", "violet", "teal", "rose", "amber"];
const FILTERS = ["Design", "Frontend", "Needs review", "Q4"];

function BadgeDemo() {
  const [tags, setTags] = useState(FILTERS);
  return (
    <Variants>
      <Variant label="Plans">
        <Badge tone="info">Pro</Badge>
        <Badge tone="success">Teams</Badge>
        <Badge tone="amber">Guest</Badge>
        <Badge>Trial</Badge>
      </Variant>
      <Variant label="Sizes">
        <Badge size="sm">Small</Badge>
        <Badge size="md">Medium</Badge>
        <Badge size="lg">Large</Badge>
      </Variant>
      <Variant label="Every tone" className="sm:col-span-2">
        {TONES.map((t) => (
          <Badge key={t} tone={t}>
            {t}
          </Badge>
        ))}
      </Variant>
      <Variant label="With an icon">
        <Badge tone="success">
          <CheckCircle2 weight="fill" />
          Deployed
        </Badge>
        <Badge tone="warning">
          <Clock weight="bold" />
          Pending
        </Badge>
        <Badge tone="destructive">
          <XCircle weight="fill" />
          Failed
        </Badge>
        <Badge tone="brand" size="lg">
          <Sparkle weight="fill" />
          New
        </Badge>
      </Variant>
      <Variant label="As a link · as a button">
        <Badge tone="info" render={<a href="#kobra-badge" />}>
          Changelog
          <ArrowUpRight weight="bold" />
        </Badge>
        <Badge tone="outline" render={<button type="button" />}>
          Filter
        </Badge>
        <Badge tone="solid" render={<a href="#kobra-badge" />}>
          Upgrade
        </Badge>
      </Variant>
      <Variant label="Dismissible">
        {tags.length ? (
          tags.map((t) => (
            <Badge key={t} tone="neutral">
              {t}
              <BadgeDismiss aria-label={`Remove ${t}`} onClick={() => setTags((x) => x.filter((y) => y !== t))} />
            </Badge>
          ))
        ) : (
          <span className="text-[13px] text-muted-foreground">
            No filters.{" "}
            <button type="button" className="underline underline-offset-3 hover:text-foreground" onClick={() => setTags(FILTERS)}>
              Reset
            </button>
          </span>
        )}
      </Variant>
      <Variant label="Long label (truncates)">
        <Badge tone="violet" className="max-w-48" title="customer-success/enterprise-onboarding-playbook-2026">
          <span className="truncate">customer-success/enterprise-onboarding-playbook-2026</span>
        </Badge>
      </Variant>
    </Variants>
  );
}

// ---------------------------------------------------------------- marker

const STATUSES: MarkerStatus[] = ["idle", "running", "success", "warning", "error"];

function MarkerDemo() {
  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,14rem)]">
      <ol className="flex min-w-0 flex-col gap-3" aria-label="Activity">
        <Marker variant="separator" render={<li />}>
          <MarkerContent>Today</MarkerContent>
        </Marker>
        <Marker render={<li />}>
          <MarkerIcon className="text-success">
            <CheckCircle2 />
          </MarkerIcon>
          <MarkerContent>Build passed in 42s</MarkerContent>
        </Marker>
        <Marker render={<li />}>
          <MarkerIndicator status="running" />
          <MarkerContent>
            Deploying <strong>web</strong> to production
          </MarkerContent>
        </Marker>
        <Marker render={<li />}>
          <MarkerIndicator status="warning" />
          <MarkerContent>2 checks need a review</MarkerContent>
        </Marker>
        <Marker render={<li />}>
          <MarkerIndicator status="error" />
          <MarkerContent>
            Migration failed at step 3. <a href="#kobra-marker">View logs</a>
          </MarkerContent>
        </Marker>
        <Marker render={<li />}>
          <MarkerIndicator status="idle" />
          <MarkerContent>Queued behind 2 runs</MarkerContent>
        </Marker>
        <Marker variant="separator" render={<li />}>
          <MarkerContent>Yesterday</MarkerContent>
        </Marker>
        <Marker render={<li />}>
          <MarkerIcon>
            <GitCommit />
          </MarkerIcon>
          <MarkerContent>
            <strong>Maya Chen</strong> pushed 3 commits to <strong>feat/onboarding-checklist-with-a-very-long-branch-name-that-wraps</strong> and asked the agent to open a pull request
          </MarkerContent>
        </Marker>
        <Marker render={<li />}>
          <MarkerIcon className="text-brand">
            <Rocket />
          </MarkerIcon>
          <MarkerContent>Released v2.4.0</MarkerContent>
        </Marker>
      </ol>
      <div className="flex flex-col gap-6">
        <Variant label="Indicator statuses">
          <div className="flex flex-col gap-2">
            {STATUSES.map((s) => (
              <Marker key={s}>
                <MarkerIndicator status={s} />
                <MarkerContent>{s}</MarkerContent>
              </Marker>
            ))}
          </div>
        </Variant>
        <Variant label="Separator">
          <Marker variant="separator">
            <MarkerContent>3 new messages</MarkerContent>
          </Marker>
        </Variant>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- kbd

function KbdDemo() {
  return (
    <TooltipProvider>
      <Variants>
        <Variant label="Sizes: sm · md · lg · xl">
          {(["sm", "md", "lg", "xl"] as const).map((s) => (
            <KbdGroup key={s}>
              <Kbd size={s}>⌘</Kbd>
              <Kbd size={s}>K</Kbd>
            </KbdGroup>
          ))}
        </Variant>
        <Variant label="Single keys">
          <Kbd>Esc</Kbd>
          <Kbd>↵</Kbd>
          <Kbd>⇧</Kbd>
          <Kbd>Tab</Kbd>
          <Kbd>/</Kbd>
          <KbdGroup>
            <Kbd>←</Kbd>
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            <Kbd>→</Kbd>
          </KbdGroup>
        </Variant>
        <Variant label={`Platform-aware (mod = ${MOD_KEY} here)`}>
          <Shortcut keys="mod+K" />
          <Shortcut keys="mod+shift+P" />
          <Shortcut keys="shift+enter" />
          <Shortcut keys="alt+up" />
        </Variant>
        <Variant label="In a sentence">
          <p className="text-sm text-muted-foreground">
            Press <Kbd size="sm">/</Kbd> to search, <Shortcut keys="mod+enter" size="sm" className="align-middle" /> to send.
          </p>
        </Variant>
        <Variant label="In buttons">
          <Button size="sm">
            Search <Shortcut keys="mod+K" size="sm" />
          </Button>
          <Button size="sm" variant="outline">
            Save <Shortcut keys="mod+S" size="sm" />
          </Button>
        </Variant>
        <Variant label="In a tooltip (hover · static)">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button size="sm" variant="secondary">
                Hover me
              </Button>
            </TooltipTrigger>
            <TooltipContent className="flex items-center gap-2">
              Command menu <Shortcut keys="mod+K" size="sm" />
            </TooltipContent>
          </Tooltip>
          <div data-slot="tooltip-content" className="flex items-center gap-2 rounded-md bg-foreground px-3 py-1.5 text-xs text-background">
            Command menu <Shortcut keys="mod+K" size="sm" />
          </div>
        </Variant>
      </Variants>
    </TooltipProvider>
  );
}

// ---------------------------------------------------------------- lightbox

const GALLERY: [number, number, number][] = [
  [10, 1200, 800],
  [11, 800, 1200],
  [15, 1200, 900],
  [16, 900, 1200],
  [28, 1600, 900],
  [29, 1000, 1000],
  [37, 800, 1100],
  [42, 1200, 800],
  [48, 1400, 800],
  [54, 900, 1200],
  [57, 1200, 900],
  [76, 1100, 800],
];
const PHOTOS: LightboxImage[] = GALLERY.map(([id, w, h], i) => ({
  src: photo(id, w, h),
  srcSet: `${photo(id, Math.round(w / 2), Math.round(h / 2))} ${Math.round(w / 2)}w, ${photo(id, w, h)} ${w}w`,
  width: w,
  height: h,
  alt: `Photo ${i + 1} of ${GALLERY.length}, Lorem Picsum #${id}`,
  credit: { name: `Unsplash · Picsum #${id}`, href: `https://picsum.photos/id/${id}/info` },
}));

function LightboxDemo() {
  const [rowHeight, setRowHeight] = useState<"120" | "180" | "240">("180");
  const [mode, setMode] = useState<"Ripple" | "Fade">("Ripple");
  const [minPerRow, setMinPerRow] = useState<"1" | "2" | "3">("2");
  const [empty, setEmpty] = useState<"Photos" | "Empty">("Photos");
  return (
    <>
      <Controls>
        <Control label="Row height">
          <Segmented value={rowHeight} options={["120", "180", "240"] as const} onChange={setRowHeight} />
        </Control>
        <Control label="Open">
          <Segmented value={mode} options={["Ripple", "Fade"] as const} onChange={setMode} />
        </Control>
        <Control label="Min per row">
          <Segmented value={minPerRow} options={["1", "2", "3"] as const} onChange={setMinPerRow} />
        </Control>
        <Control label="Data">
          <Segmented value={empty} options={["Photos", "Empty"] as const} onChange={setEmpty} />
        </Control>
      </Controls>
      <div className="max-h-[560px] overflow-y-auto rounded-lg">
        <Lightbox images={empty === "Empty" ? [] : PHOTOS} rowHeight={Number(rowHeight)} rippleZoom={mode === "Ripple"} minPerRow={Number(minPerRow)} />
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Photos from{" "}
        <a href="https://unsplash.com" target="_blank" rel="noopener noreferrer" className="underline underline-offset-3 hover:text-foreground">
          Unsplash
        </a>{" "}
        via{" "}
        <a href="https://picsum.photos" target="_blank" rel="noopener noreferrer" className="underline underline-offset-3 hover:text-foreground">
          Lorem Picsum
        </a>
      </p>
    </>
  );
}

// ---------------------------------------------------------------- qr code

// Made-up addresses: they look the part but belong to no one.
const COINS = [
  { id: "btc", name: "Bitcoin", ticker: "BTC", mono: "B", tone: "bg-chart-1", uri: "bitcoin:bc1qshipw1thdemo0x9f3k7l2m4n6p8r0t2v4x6z8c0e2g4j" },
  { id: "eth", name: "Ethereum", ticker: "ETH", mono: "E", tone: "bg-chart-4", uri: "ethereum:0x5h1Pw17hDeM0000a1b2c3d4e5f60718293a4b5c6" },
  { id: "sol", name: "Solana", ticker: "SOL", mono: "S", tone: "bg-chart-6", uri: "solana:ShipW1thDemoAddr3ss1111111111111111111111111" },
  { id: "usdt", name: "Tether", ticker: "USDT", mono: "T", tone: "bg-chart-2", uri: "ethereum:0xDeM0Tether0000000000000000000000000000ab12?token=usdt" },
] as const;

function CoinTile({ mono, tone }: { mono: string; tone: string }) {
  return <span className={cn("flex size-full items-center justify-center rounded-full text-[15px] font-semibold text-primary-foreground", tone)}>{mono}</span>;
}

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

function QrDemo() {
  const [coin, setCoin] = useState<(typeof COINS)[number]["id"]>("btc");
  const [tone, setTone] = useState<"auto" | "light">("auto");
  const [size, setSize] = useState<"160" | "200" | "240">("200");
  const [url, setUrl] = useState("https://app.shipwith.si/brand");
  const debounced = useDebounced(url, 300);
  const c = COINS.find((x) => x.id === coin)!;
  return (
    <>
      <Controls>
        <Control label="Tone">
          <Segmented value={tone} options={["auto", "light"] as const} onChange={setTone} />
        </Control>
        <Control label="Size">
          <Segmented value={size} options={["160", "200", "240"] as const} onChange={setSize} />
        </Control>
      </Controls>
      <Variants>
        <Variant label="Receive crypto (logo, ECC H)">
          <div className="flex flex-col items-center gap-4">
            <label className="relative w-50">
              <span className="sr-only">Coin</span>
              <select
                value={coin}
                onChange={(e) => setCoin(e.target.value as typeof coin)}
                className="h-8 w-full appearance-none rounded-lg border border-input bg-background ps-2.5 pe-8 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/25"
              >
                {COINS.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} ({x.ticker})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute end-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" weight="bold" />
            </label>
            <QrCode value={c.uri} size={Number(size)} tone={tone} label={`Receive ${c.name}`} logo={<CoinTile mono={c.mono} tone={c.tone} />} />
          </div>
        </Variant>
        <Variant label="A URL (type to ripple)">
          <div className="flex w-full flex-col items-center gap-4">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              aria-label="Text to encode"
              className="h-8 w-full max-w-60 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/25"
            />
            <QrCode value={debounced} size={Number(size)} tone={tone} colors={["var(--chart-4)", "var(--chart-7)"]} />
          </div>
        </Variant>
        <Variant label="Logo mark, ink">
          <QrCode value="https://shipwith.si" size={140} tone={tone} colors={["var(--foreground)"]} logo={<Logo size={30} />} />
        </Variant>
        <Variant label="Empty · too long">
          <QrCode value="" size={140} tone={tone} />
          <QrCode value={"x".repeat(3000)} size={140} tone={tone} label="Too long to encode" />
        </Variant>
      </Variants>
    </>
  );
}

// ---------------------------------------------------------------- advertisement

const ADS: Ad[] = [
  { title: "shipwith Pro", body: "Agents that keep working after you close the laptop. Unlimited runs, priority models and team seats.", href: "https://app.shipwith.si", logo: <Logo size={28} /> },
  { title: "Marketplace", body: "Connect Gmail, Linear, GitHub and Supabase in a click, then hand your agents the keys they need and nothing more.", href: "https://app.shipwith.si", logo: <Storefront className="text-foreground" /> },
  { title: "Agents CLI", body: "npx shipwith turns a spec into a pull request from your terminal. Watch every step, approve every merge.", href: "https://www.npmjs.com/package/shipwith", logo: <Terminal className="text-foreground" /> },
];

function AdvertisementDemo() {
  return (
    <Variants>
      <Variant label="Three ads, 9s each (hover to pause)">
        <Advertisement ads={ADS} />
      </Variant>
      <Variant label="interval={3000}, label">
        <Advertisement ads={[...ADS].reverse()} interval={3000} label="Partner" />
      </Variant>
      <Variant label="One ad (no rotation)">
        <Advertisement ads={ADS.slice(0, 1)} />
      </Variant>
      <Variant label="Long title · no ads">
        <div className="flex w-full flex-col gap-4">
          <Advertisement
            ads={[{ title: "shipwith for Enterprise teams with very long names", body: "SSO, audit logs and a private model gateway for organisations that need one, with a support line that answers.", href: "https://app.shipwith.si", logo: <Logo size={28} /> }]}
          />
          <p className="text-[13px] text-tertiary">
            <code className="font-mono">ads={"{[]}"}</code> renders nothing.
          </p>
          <Advertisement ads={[]} />
        </div>
      </Variant>
    </Variants>
  );
}

// ---------------------------------------------------------------- demos

export const demos: KobraDemo[] = [
  {
    slug: "avatar",
    name: "Avatar",
    category: "Content",
    description: "An image or fallback representing a person.",
    differences:
      "Built on Radix Avatar (Kobra uses Base UI). Five sizes instead of three, a rounded-square shape, AvatarBadge status dots, an optional tooltip and a `max` on groups. Fallbacks are neutral tone, not colours.",
    render: () => <AvatarDemo />,
  },
  {
    slug: "badge",
    name: "Badge",
    category: "Content",
    description: "A compact status or category label.",
    differences: "Kobra's blue / green / amber / grey map to info / success / warning / neutral, plus destructive, brand, solid, outline and four chart hues. Flat tints with a hairline instead of Kobra's raised look. BadgeDismiss is ours.",
    render: () => <BadgeDemo />,
  },
  {
    slug: "marker",
    name: "Marker",
    category: "Content",
    description: "A labeled point or status marker.",
    differences: "Same Marker (default / separator), MarkerIcon and MarkerContent shape; MarkerIndicator (status dot with a running pulse) is an addition. Phosphor icons instead of Tabler.",
    render: () => (
      <Stage minHeight={0} className="block">
        <MarkerDemo />
      </Stage>
    ),
  },
  {
    slug: "kbd",
    name: "Kbd",
    category: "Content",
    description: "Keyboard input and shortcut hints.",
    differences: "Default size is md (Kobra's preview defaults to xl). Keys are a raised paper chip, not a grey fill. Shortcut (platform-aware, spoken labels) is ours; keys adapt inside tooltips, solid buttons and menus like Kobra's.",
    render: () => <KbdDemo />,
  },
  {
    slug: "lightbox",
    name: "Lightbox",
    category: "Content",
    description: "Photos in justified rows that open with a ripple zoom.",
    differences:
      "Radix Dialog instead of Base UI. Our ripple: the photo flies out of its tile while the backdrop spreads from it as a circle and the other tiles dip in a wave (Kobra ripples the tiles themselves). Swipe down also closes on touch.",
    render: () => <LightboxDemo />,
  },
  {
    slug: "qr-code",
    name: "QR Code",
    category: "Content",
    description: "A scannable code in dots that ripples each time what it encodes changes.",
    differences: "Drawn from qrcode-generator's matrix in our own SVG; the ripple is CSS keyframes staggered by distance. Coin logos are monogram tiles, not brand marks. Empty and too-long values show a message.",
    render: () => <QrDemo />,
  },
  {
    slug: "advertisement",
    name: "Advertisement",
    category: "Content",
    description: "A sponsor slot that turns through its ads on a line that fills.",
    differences: "Adds dots to switch ads by hand, a counter under reduced motion, and pauses offscreen and in hidden tabs as well as on hover and focus. Logos sit on a muted tile.",
    render: () => <AdvertisementDemo />,
  },
];
