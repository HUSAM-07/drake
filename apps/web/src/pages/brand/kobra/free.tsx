// Kobra demos for /brand: see _demo.tsx. The free group: input OTP, navigation menu, video,
// carousel, AI editor, command menu, toast, conversation, halftone dots and sound.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Segmented } from "@/components/ui";
import { Switch } from "@/components/ui/switch";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  Bridge,
  Code,
  Copy,
  Database,
  Globe,
  HardDrives,
  LifeBuoy,
  Link2,
  Laptop,
  Moon,
  Rocket,
  Search,
  ShieldCheck,
  SignIn,
  Sun,
  Terminal,
  Upload,
  Users,
  Volume2,
  Zap,
} from "@/components/icons-kobra";
import { useTheme } from "@/lib/theme";
import { Button } from "@/components/kobra/button";
import { copyText } from "@/components/kobra/_shared";
import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from "@/components/kobra/input-otp";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/kobra/navigation-menu";
import { Video, type VideoGlass } from "@/components/kobra/video";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/kobra/carousel";
import { AIEditor } from "@/components/kobra/ai-editor";
import { CommandMenu, type CommandMenuAction } from "@/components/kobra/command-menu";
import { Toaster, toast, TOAST_POSITIONS, type ToastPosition } from "@/components/kobra/toast";
import { Conversation, ConversationBubble, ConversationContent, ConversationReactions, ConversationTyping } from "@/components/kobra/conversation";
import { HalftoneDots } from "@/components/kobra/halftone-dots";
import { SoundProvider, SoundToggle, type SoundCue } from "@/components/kobra/sound";
import { photo, SAMPLE_VIDEO, SAMPLE_VIDEO_POSTER, Stage, Variant, Variants, type KobraDemo } from "./_demo";

/* ------------------------------------------------------------------ input otp */

function OTP({ max = 6, split = true, ...props }: { max?: number; split?: boolean } & Partial<React.ComponentProps<typeof InputOTP>>) {
  const half = Math.ceil(max / 2);
  return (
    <InputOTP maxLength={max} {...props}>
      {split ? (
        <>
          <InputOTPGroup>
            {Array.from({ length: half }, (_, i) => (
              <InputOTPSlot key={i} index={i} />
            ))}
          </InputOTPGroup>
          <InputOTPSeparator />
          <InputOTPGroup>
            {Array.from({ length: max - half }, (_, i) => (
              <InputOTPSlot key={i} index={half + i} />
            ))}
          </InputOTPGroup>
        </>
      ) : (
        <InputOTPGroup>
          {Array.from({ length: max }, (_, i) => (
            <InputOTPSlot key={i} index={i} />
          ))}
        </InputOTPGroup>
      )}
    </InputOTP>
  );
}

function InputOTPDemo() {
  const [run, setRun] = useState(0);
  const [done, setDone] = useState("");
  return (
    <div className="space-y-6">
      <Stage minHeight={200}>
        <div className="flex w-full max-w-[26rem] flex-col items-center gap-3">
          <OTP key={run} onComplete={setDone} />
          <div className="flex w-full items-center justify-between gap-3 text-[13px] text-muted-foreground">
            <span>
              The code that passes is <span className="font-mono text-foreground">800813</span>. Paste works too.
            </span>
            <Button size="xs" variant="ghost" onClick={() => (setRun((r) => r + 1), setDone(""))}>
              Reset
            </Button>
          </div>
          {done && <span className="sr-only">Verified {done}</span>}
        </div>
      </Stage>
      <Variants>
        <Variant label="Disabled">
          <OTP disabled defaultValue="123" />
        </Variant>
        <Variant label="Four digits, no check">
          <OTP max={4} split={false} validCode={null} className="max-w-[15rem]" />
        </Variant>
      </Variants>
    </div>
  );
}

/* ------------------------------------------------------------------ navigation menu */

const HERE = "#kobra-navigation-menu";

function NavDemoMenu({ collapsed }: { collapsed?: boolean }) {
  return (
    <NavigationMenu collapsed={collapsed} aria-label="Product site">
      <NavigationMenuList>
        <NavigationMenuItem>
          <NavigationMenuTrigger>Product</NavigationMenuTrigger>
          <NavigationMenuContent>
            <div className="grid w-full gap-2 sm:w-[min(36rem,calc(100vw-3rem))] sm:grid-cols-[15rem_1fr]">
              <NavigationMenuLink href={HERE} data-slot="navigation-menu-featured" className="group/feat flex flex-col overflow-hidden rounded-lg bg-card outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/25">
                <img src={photo(1043, 480, 300)} alt="" className="aspect-[16/10] w-full object-cover" loading="lazy" />
                <span className="flex flex-col gap-1 p-3">
                  <span className="text-sm font-medium">One place for agents</span>
                  <span className="text-[13px] leading-snug text-muted-foreground">Teammates, sandboxes and deploys, wired to the tools you already use.</span>
                  <span className="mt-1 inline-flex items-center gap-1 text-[13px] font-medium text-info">
                    See how it works <ArrowRight weight="bold" className="size-3 transition-transform group-hover/feat:translate-x-0.5" />
                  </span>
                </span>
              </NavigationMenuLink>
              <div className="flex flex-col">
                <NavigationMenuLink href={HERE} title="Agents" description="Always-on teammates that pick up work from chat, email and your board." />
                <NavigationMenuLink href={HERE} title="Sandboxes" description="A clean machine per task, with your repo and secrets already in place." />
                <NavigationMenuLink href={HERE} title="Deploys" description="Preview every pull request, promote the one that passed." />
              </div>
            </div>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuTrigger>Solutions</NavigationMenuTrigger>
          <NavigationMenuContent>
            <div className="w-full sm:w-[min(36rem,calc(100vw-3rem))]">
              <div className="grid gap-0.5 sm:grid-cols-2">
                <NavigationMenuLink href={HERE} icon={<Rocket />} title="Startups" description="Ship the roadmap with a team of two and a few agents." />
                <NavigationMenuLink href={HERE} icon={<Zap />} title="Support" description="Answer the queue overnight and hand over what needs a person." />
                <NavigationMenuLink href={HERE} icon={<ShieldCheck />} title="Enterprise" description="SSO, audit logs and approvals before anything leaves the building." />
                <NavigationMenuLink href={HERE} icon={<Database />} title="Data teams" description="Migrations dry-run on a branch first, then applied with a receipt." />
                <NavigationMenuLink href={HERE} icon={<Users />} title="Agencies" description="One workspace per client, with its own agents and keys." />
                <NavigationMenuLink href={HERE} icon={<Code />} title="Open source" description="Triage issues and review pull requests while you sleep." />
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-2.5 pt-2.5 pb-1 text-[13px]">
                <NavigationMenuLink href={HERE} className="inline-flex items-center gap-1 font-medium text-info hover:underline">
                  See all solutions <ArrowRight weight="bold" className="size-3" />
                </NavigationMenuLink>
                <span className="flex-1" />
                {["Sales", "Careers", "Status", "Support"].map((l) => (
                  <NavigationMenuLink key={l} href={HERE} className="text-muted-foreground hover:text-foreground">
                    {l}
                  </NavigationMenuLink>
                ))}
              </div>
            </div>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuTrigger>Resources</NavigationMenuTrigger>
          <NavigationMenuContent>
            <div className="grid w-full gap-0.5 sm:w-[min(30rem,calc(100vw-3rem))] sm:grid-cols-2">
              <NavigationMenuLink href={HERE} icon={<BookOpen />} title="Docs" description="Guides and reference for every connector." />
              <NavigationMenuLink href={HERE} icon={<Terminal />} title="CLI" description="Run an agent from your terminal." />
              <NavigationMenuLink href={HERE} icon={<Code />} title="API" description="Every endpoint, with examples." />
              <NavigationMenuLink href={HERE} icon={<Globe />} title="Changelog" description="What shipped this week." />
              <NavigationMenuLink href={HERE} icon={<Users />} title="Community" description="Ask, share, and show what you built." />
              <NavigationMenuLink href={HERE} icon={<LifeBuoy />} title="Help" description="Talk to a person, not a form." />
            </div>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuLink href={HERE}>Pricing</NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>
    </NavigationMenu>
  );
}

function NavigationMenuDemo() {
  return (
    <div className="space-y-6">
      <Stage minHeight={460} className="items-start">
        <NavDemoMenu />
      </Stage>
      <Variant label="Phone layout (forced): a disclosure list">
        <div className="w-full rounded-lg bg-background p-3">
          <NavDemoMenu collapsed />
        </div>
      </Variant>
    </div>
  );
}

/* ------------------------------------------------------------------ video */

const VTT = `WEBVTT

00:00:00.500 --> 00:00:03.500
A flower opening, sped up.

00:00:03.800 --> 00:00:07.500
Days of growth in a few seconds.
`;

function VideoDemo() {
  const [glass, setGlass] = useState<"Liquid glass" | "Blur">("Liquid glass");
  const captions = useMemo(() => {
    const url = URL.createObjectURL(new Blob([VTT], { type: "text/vtt" }));
    return [{ src: url, srclang: "en", label: "English" }];
  }, []);
  useEffect(() => () => URL.revokeObjectURL(captions[0]!.src), [captions]);
  const g: VideoGlass = glass === "Blur" ? "blur" : "liquid";
  return (
    <div className="space-y-5">
      <Segmented value={glass} options={["Liquid glass", "Blur"] as const} onChange={setGlass} className="w-full max-w-xs" />
      <Video src={SAMPLE_VIDEO} poster={SAMPLE_VIDEO_POSTER} title="Spring, in seven seconds" youtubeUrl="https://www.youtube.com" captions={captions} glass={g} className="mx-auto max-w-2xl" />
      <Variants>
        <Variant label="No title, no extras">
          <Video src={SAMPLE_VIDEO} glass={g} muted loop className="max-w-xs" />
        </Variant>
        <Variant label="Error: the source won't load">
          <Video src="https://interactive-examples.mdn.mozilla.net/media/missing.mp4" glass={g} className="max-w-xs" />
        </Variant>
      </Variants>
    </div>
  );
}

/* ------------------------------------------------------------------ carousel */

const PLACES = [
  { id: 1015, title: "Valley River", description: "Telemark, Norway" },
  { id: 1018, title: "High Pasture", description: "Valais, Switzerland" },
  { id: 1039, title: "Falls Trail", description: "Snoqualmie, Washington" },
  { id: 1043, title: "Glass Pavilion", description: "Bilbao, Spain" },
  { id: 1050, title: "Sea Stack Point, the long walk round the headland at low tide", description: "Cornwall, United Kingdom" },
];

function CarouselDemo() {
  const [style, setStyle] = useState<"Arc" | "Frame">("Arc");
  const s = style === "Arc" ? "arc" : "frame";
  return (
    <div className="space-y-5">
      <Segmented value={style} options={["Arc", "Frame"] as const} onChange={setStyle} className="w-full max-w-[14rem]" />
      <Stage minHeight={420} className="overflow-hidden">
        <Carousel key={s} style={s} aria-label="Places">
          <CarouselContent>
            {PLACES.map((p) => (
              <CarouselItem key={p.id} title={p.title} description={p.description} href="#kobra-carousel">
                <img src={photo(p.id, 600, 760)} alt="" draggable={false} />
              </CarouselItem>
            ))}
          </CarouselContent>
          <CarouselPrevious />
          <CarouselNext />
        </Carousel>
      </Stage>
      <Variant label="Empty">
        <Carousel style={s} aria-label="No places" className="max-w-xs">
          <CarouselContent>{[]}</CarouselContent>
        </Carousel>
      </Variant>
    </div>
  );
}

/* ------------------------------------------------------------------ ai editor */

const ESSAY = `Most agents fail quietly. They finish the task they were given, report success, and leave the part nobody asked about exactly as broken as it was before. The fix is rarely a smarter model; it is a narrower brief, a sandbox that looks like production, and a receipt for every change.

Give the agent less room and more context, and it stops guessing.`;

function AIEditorDemo() {
  return (
    <Stage minHeight={320} className="items-start">
      <div className="flex w-full max-w-xl flex-col gap-3">
        <span className="font-mono text-[11px] tracking-wide text-tertiary uppercase">Select some text</span>
        <AIEditor title="Small briefs" answer="Agents usually fail without a sound: they do what was asked, call it done, and never touch what sits next to it.">
          {ESSAY}
        </AIEditor>
      </div>
    </Stage>
  );
}

/* ------------------------------------------------------------------ command menu */

const FREE = ["input-otp", "navigation-menu", "video", "carousel", "ai-editor", "command-menu", "toast", "conversation", "halftone-dots", "sound"];
const jump = (slug: string) => document.getElementById(`kobra-${slug}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

function CommandMenuDemo() {
  const { pref, setPref } = useTheme();
  const [last, setLast] = useState<string | null>(null);
  const did = (what: string, fn?: () => void) => () => {
    fn?.();
    setLast(what);
  };
  const actions: CommandMenuAction[] = [
    {
      id: "search",
      label: "Search components…",
      group: "Components",
      icon: <Search />,
      crumb: "Components",
      placeholder: "Search free components…",
      children: FREE.map((slug) => ({ id: `c-${slug}`, label: slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()), onSelect: did(`Jumped to ${slug}`, () => jump(slug)) })),
    },
    { id: "next", label: "Next component", group: "Components", icon: <ArrowRight />, shortcut: "mod+J", onSelect: did("Jumped to Toast", () => jump("toast")) },
    { id: "prev", label: "Previous component", group: "Components", icon: <ArrowLeft />, shortcut: "mod+shift+J", onSelect: did("Jumped to AI Editor", () => jump("ai-editor")) },
    { id: "copy", label: "Copy link to this demo", group: "Components", icon: <Link2 />, hint: "Link", onSelect: did("Copied the link", () => void copyText(`${location.origin}${location.pathname}#kobra-command-menu`)) },
    { id: "signin", label: "Sign in", group: "Settings", icon: <SignIn />, disabled: true },
    {
      id: "theme",
      label: "Theme",
      group: "Settings",
      icon: <Sun />,
      placeholder: "Pick a theme…",
      children: [
        { id: "light", label: "Light", icon: <Sun />, badge: pref === "light" ? "Current" : undefined, onSelect: did("Theme: light", () => setPref("light")) },
        { id: "dark", label: "Dark", icon: <Moon />, badge: pref === "dark" ? "Current" : undefined, onSelect: did("Theme: dark", () => setPref("dark")) },
        { id: "system", label: "Match system", icon: <Laptop />, badge: pref === "system" ? "Current" : undefined, onSelect: did("Theme: system", () => setPref("system")) },
      ],
    },
    { id: "sound", label: "Mute interface sounds", group: "Settings", icon: <Volume2 />, onSelect: did("Muted (demo)") },
    { id: "copy-id", label: "Copy workspace ID", group: "Settings", icon: <Copy />, hidden: true, keywords: ["workspace", "id"], onSelect: did("Copied ws_7f3a (hidden until searched)") },
  ];
  return (
    <Stage minHeight={200}>
      <div className="flex flex-col items-center gap-3 text-center">
        <CommandMenu actions={actions} hotkey="visible" />
        <p className="text-[13px] text-muted-foreground">
          {last ?? "Try Theme, or type “workspace” to find a hidden command. Search for “zebra” for the empty state."}
        </p>
      </div>
    </Stage>
  );
}

/* ------------------------------------------------------------------ toast */

const POSITION_LABEL: Record<ToastPosition, string> = {
  "top-start": "Top start",
  "top-center": "Top center",
  "top-end": "Top end",
  "bottom-start": "Bottom start",
  "bottom-center": "Bottom center",
  "bottom-end": "Bottom end",
};

function ToastDemo() {
  const [position, setPosition] = useState<ToastPosition>("bottom-end");
  const [progress, setProgress] = useState(true);
  const o = { progress };
  const buttons: [string, () => void][] = [
    ["Message", () => toast("Saved to drafts", o)],
    ["Description", () => toast("Migration ready", { ...o, description: "Dry-ran it on acme-prod: 3 tables change, nothing is dropped." })],
    ["Action", () => toast("Archived 12 threads", { ...o, action: { label: "Undo", onClick: () => toast.success("Restored 12 threads", o) } })],
    [
      "Promise",
      () =>
        void toast
          .promise(new Promise<number>((res, rej) => setTimeout(() => (Math.random() > 0.25 ? res(9.9) : rej(new Error("timeout"))), 1800)), {
            loading: "Deploying preview…",
            success: (s) => `Deployed in ${s}s`,
            error: "Deploy timed out",
          }, o)
          .catch(() => {}),
    ],
    ["Success", () => toast.success("Pull request merged", o)],
    ["Error", () => toast.error("Couldn't reach the server", o)],
    ["Warning", () => toast.warning("Your trial ends in 3 days", o)],
    ["Info", () => toast.info("A new version is available", o)],
    ["Long text", () => toast("This one has a very long message that keeps going so you can check how a toast wraps when the words don't fit on a single line", { ...o, description: "And a description under it, which wraps as well." })],
    ["Sticky", () => toast("Stays until dismissed", { duration: Infinity })],
  ];
  return (
    <div className="space-y-5">
      <Toaster position={position} />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
          Position
          <select value={position} onChange={(e) => setPosition(e.target.value as ToastPosition)} className="h-8 rounded-md border border-border bg-background px-2 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/30">
            {TOAST_POSITIONS.map((p) => (
              <option key={p} value={p}>
                {POSITION_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Switch checked={progress} onCheckedChange={setProgress} data-sound={progress ? "toggleOff" : "toggleOn"} />
          Lifetime bar
        </label>
      </div>
      <Stage minHeight={160}>
        <div className="flex max-w-lg flex-wrap justify-center gap-2">
          {buttons.map(([label, fn]) => (
            <Button key={label} variant="outline" size="sm" onClick={fn}>
              {label}
            </Button>
          ))}
          <Button variant="ghost" size="sm" onClick={() => toast.dismiss()}>
            Dismiss all
          </Button>
        </div>
      </Stage>
      <p className="text-[13px] text-muted-foreground">Hover or focus the stack to fan it out and pause the timers; drag a toast sideways to dismiss it, or press Esc on it.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ conversation */

type Line = { me: boolean; text: string; at: string };
const SCRIPT: Line[] = [
  { me: true, text: "Did the nightly migration run?", at: "9:02" },
  { me: false, text: "It did. Dry-ran on a branch first, then applied to acme-prod.", at: "9:02" },
  { me: false, text: "Three tables changed, nothing dropped. Took 9.9s.", at: "9:02" },
  { me: true, text: "Nice. Send me the receipt?", at: "9:03" },
  { me: false, text: "Posted it to #deploys, with the diff.", at: "9:03" },
];

function ConversationDemo() {
  const [shown, setShown] = useState(1);
  const [typing, setTyping] = useState(false);
  const [run, setRun] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setShown(1);
    setTyping(false);
  }, [run]);
  useEffect(() => {
    if (shown >= SCRIPT.length) return;
    const next = SCRIPT[shown]!;
    const t1 = window.setTimeout(() => setTyping(!next.me), 500);
    const t2 = window.setTimeout(() => {
      setTyping(false);
      setShown((n) => n + 1);
    }, next.me ? 900 : 1700);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [shown, run]);
  const group = (lines: Line[]): ReactNode =>
    lines.map((l, i) => (
      <ConversationBubble key={i} align={l.me ? "end" : "start"} sentAt={`Today ${l.at}`}>
        <ConversationContent>{l.text}</ConversationContent>
      </ConversationBubble>
    ));
  return (
    <div className="space-y-6">
      <Stage minHeight={340} className="items-start">
        <div className="flex w-full max-w-md flex-col gap-4">
          <Conversation aria-label="Chat with the release agent">
            {group(SCRIPT.slice(0, shown))}
            {typing && <ConversationTyping className="mt-3" />}
          </Conversation>
          <div ref={end} className="flex items-center justify-between text-[13px] text-muted-foreground">
            <span>Tap a bubble to see when it was sent.</span>
            <Button size="xs" variant="ghost" onClick={() => setRun((r) => r + 1)}>
              Replay
            </Button>
          </div>
        </div>
      </Stage>
      <Variants>
        <Variant label="Variants">
          <Conversation className="w-full">
            {(["secondary", "muted", "tinted", "outline", "destructive", "ghost"] as const).map((v) => (
              <ConversationBubble key={v} variant={v} className="mt-1.5">
                <ConversationContent>{v === "destructive" ? "Couldn't send: the connector is offline." : `The ${v} bubble.`}</ConversationContent>
              </ConversationBubble>
            ))}
          </Conversation>
        </Variant>
        <Variant label="Reactions, a link bubble and long text">
          <Conversation className="w-full">
            <ConversationBubble align="end" className="mb-4">
              <ConversationContent>Shipped the fix 🎉</ConversationContent>
              <ConversationReactions align="start">👍 2</ConversationReactions>
            </ConversationBubble>
            <ConversationBubble>
              <ConversationContent render={<a href="#kobra-conversation" />} className="underline-offset-2 hover:underline">
                github.com/acme/web/pull/1482
              </ConversationContent>
            </ConversationBubble>
            <ConversationBubble>
              <ConversationContent>Averyveryveryverylongwordwithoutanyspacesthatshouldstillwrapinsidethebubble and then some ordinary words after it.</ConversationContent>
            </ConversationBubble>
          </Conversation>
        </Variant>
      </Variants>
    </div>
  );
}

/* ------------------------------------------------------------------ halftone dots */

function HalftoneDemo() {
  const [pic, setPic] = useState<"Rocket" | "Servers" | "Bridge" | "Yours">("Rocket");
  const [displace, setDisplace] = useState(false);
  const [bursts, setBursts] = useState(0);
  const [upload, setUpload] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => () => void (upload && URL.revokeObjectURL(upload)), [upload]);
  const src = pic === "Yours" && upload ? upload : pic === "Servers" ? <HardDrives weight="duotone" /> : pic === "Bridge" ? <Bridge weight="duotone" /> : <Rocket weight="duotone" />;
  const options = (upload ? ["Rocket", "Servers", "Bridge", "Yours"] : ["Rocket", "Servers", "Bridge"]) as ("Rocket" | "Servers" | "Bridge" | "Yours")[];
  return (
    <Stage minHeight={480} className="overflow-hidden">
      <div className="flex w-full flex-col items-center gap-6">
        <HalftoneDots src={src} displace={displace} onBurst={() => setBursts((b) => b + 1)} label={pic} className="w-64 sm:w-72" />
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Segmented value={pic} options={options} onChange={setPic} className="min-w-[15rem]" />
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setUpload(URL.createObjectURL(f));
              setPic("Yours");
            }}
          />
          <Button variant="secondary" size="icon-sm" aria-label="Use your own image" onClick={() => file.current?.click()}>
            <Upload />
          </Button>
        </div>
        <div className="flex items-center gap-4 text-[13px] text-muted-foreground">
          <label className="flex items-center gap-2">
            <Switch checked={displace} onCheckedChange={setDisplace} data-sound={displace ? "toggleOff" : "toggleOn"} />
            Displace dots
          </label>
          <span aria-live="polite">{bursts ? `Scattered ${bursts}×` : "Press the picture to scatter it"}</span>
        </div>
      </div>
    </Stage>
  );
}

/* ------------------------------------------------------------------ sound */

const CUE_GROUPS: { name: string; blurb: string; cues: [SoundCue, string][] }[] = [
  { name: "Presses", blurb: "Something was hit.", cues: [["tap", "Every button. The sound you hear most."], ["select", "Rows, tabs and options; higher the further down."], ["destructive", "Delete and friends: lower, with weight."]] },
  { name: "Toggles", blurb: "The pitch says which way.", cues: [["toggleOn", "A switch or checkbox turning on: rising."], ["toggleOff", "Turning off: falling."]] },
  { name: "Surfaces", blurb: "Slower, because the view changed.", cues: [["open", "A dialog, menu or panel arriving."], ["close", "The surface going away."], ["swoosh", "Dismissing for good. Also: sound back on."]] },
  { name: "Values", blurb: "Quiet, because they repeat.", cues: [["tick", "Grabbing a slider or stepping a number."], ["sliderTick", "Each step of a drag. The softest cue."], ["key", "A digit of a one-time code, by position."]] },
  { name: "Outcomes", blurb: "The only cues with two notes.", cues: [["success", "Up a fifth: done."], ["error", "Down: it didn't work."], ["warning", "The same note twice: look at this."]] },
  { name: "Named", blurb: "Asked for with data-sound.", cues: [["copy", "On the clipboard: two quick clicks."], ["notification", "Something changed without you."], ["chirp", "Clearing a chip, or a step into a menu page."], ["command", "Running a palette command."], ["blocked", "A press on something disabled."]] },
];

function SoundDemo() {
  const [enabled, setEnabled] = useState(false);
  const [volume, setVolume] = useState(0.5);
  return (
    <SoundProvider enabled={enabled} volume={volume}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg bg-background p-3">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={enabled} onCheckedChange={setEnabled} data-sound={enabled ? "toggleOff" : "toggleOn"} />
            Interface sounds
          </label>
          <SoundToggle enabled={enabled} onEnabledChange={setEnabled} />
          <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
            Volume
            <input type="range" min={0} max={1} step={0.05} value={volume} disabled={!enabled} onChange={(e) => setVolume(Number(e.target.value))} className="w-28 accent-foreground disabled:opacity-45" aria-label="Volume" />
          </label>
          {!enabled && <span className="text-[13px] text-muted-foreground">Sound is off: turn it on, then press a card.</span>}
        </div>
        <div className="max-h-[560px] space-y-6 overflow-y-auto pe-1">
          {CUE_GROUPS.map((g) => (
            <section key={g.name} aria-label={g.name}>
              <div className="mb-2.5 flex flex-wrap items-baseline gap-x-2.5">
                <h5 className="text-sm font-medium">{g.name}</h5>
                <p className="text-sm text-muted-foreground">{g.blurb}</p>
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2">
                {g.cues.map(([cue, text], i) => (
                  <button
                    key={cue}
                    type="button"
                    data-sound={cue}
                    data-sound-index={cue === "select" || cue === "key" ? i + 2 : undefined}
                    className="flex flex-col items-start gap-1 rounded-xl bg-background p-3 text-start outline-none k-raise transition-[background-color,transform] duration-150 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/25 active:scale-[0.98] motion-reduce:active:scale-100"
                  >
                    <span className="font-mono text-xs text-foreground">{cue}</span>
                    <span className="text-[13px] leading-5 text-muted-foreground">{text}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </SoundProvider>
  );
}

/* ------------------------------------------------------------------ list */

export const demos: KobraDemo[] = [
  {
    slug: "input-otp",
    name: "Input OTP",
    category: "Free",
    description: "A segmented one-time-code input.",
    differences: "Our own input underneath instead of the input-otp package. The active slot gets an ink ring rather than one that glides between slots, and a correct code says so in green.",
    render: () => <InputOTPDemo />,
  },
  {
    slug: "navigation-menu",
    name: "Navigation Menu",
    category: "Free",
    description: "A collection of navigation links.",
    differences: "Radix NavigationMenu instead of Base UI. On phones it becomes a Menu button over a disclosure list, so nothing depends on hover.",
    render: () => <NavigationMenuDemo />,
  },
  {
    slug: "video",
    name: "Video",
    category: "Free",
    description: "A video player with liquid glass or blurred controls.",
    differences:
      "Our own player on the native <video> element (no Loomix). Kobra's liquid glass refracts the picture through the controls; our flat system has no refraction, so Liquid glass is frosted translucent controls with a light hairline, and Blur a heavier blurred band across the bottom. Speed cycles on click (shift-click goes down) instead of opening a menu.",
    render: () => <VideoDemo />,
  },
  {
    slug: "carousel",
    name: "Carousel",
    category: "Free",
    description: "A horizontally navigable content collection.",
    differences: "Our own drag and loop instead of Embla. Slides describe themselves (title, description, href) and the carousel lays out the caption.",
    render: () => <CarouselDemo />,
  },
  {
    slug: "ai-editor",
    name: "AI Editor",
    category: "Free",
    description: "A document an agent edits alongside you.",
    differences:
      "Kobra's bar also formats text (bold, italic, code…) and answers in a panel; ours is for the agent only, and its answer lands in the page as a tracked change you accept, reject or retry.",
    render: () => <AIEditorDemo />,
  },
  {
    slug: "command-menu",
    name: "Command Menu",
    category: "Free",
    description: "A fast, nested command menu.",
    differences: "cmdk and a Radix Dialog instead of kmenu. ⌘K works only while this demo is on screen. Theme really changes the page theme.",
    render: () => <CommandMenuDemo />,
  },
  {
    slug: "toast",
    name: "Toast",
    category: "Free",
    description: "Stacked status notifications with progress, actions and descriptions.",
    differences: "Our own store and stack. No smoky dissolve when swiped and no letter-by-letter reveal: toasts slide and fade. The lifetime bar is optional.",
    render: () => <ToastDemo />,
  },
  {
    slug: "conversation",
    name: "Conversation",
    category: "Free",
    description: "Messages from both sides of a chat.",
    differences: "Our chat colours: yours in ink, theirs in tone (Kobra's are blue and grey). Adds a typing bubble.",
    render: () => <ConversationDemo />,
  },
  {
    slug: "halftone-dots",
    name: "Halftone Dots",
    category: "Free",
    description: "An image rebuilt as a field of dots that morph between pictures.",
    differences:
      "Pictures are Phosphor glyphs (or your upload), not Kobra's illustrations. A press scatters the dots inside their frame and they spring back, instead of the field breaking across the page after several presses.",
    render: () => <HalftoneDemo />,
  },
  {
    slug: "sound",
    name: "Sound",
    category: "Free",
    description: "The cue every control answers a press with.",
    differences: "Synthesised with the Web Audio API in our own provider (no Web Kits Audio). Sound is opt-in per provider; slider ratchets and theme cues are not wired up automatically.",
    render: () => <SoundDemo />,
  },
];
