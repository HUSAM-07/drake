// The composer's toolbar for an agent chat: Add (files, goal, plan mode, connectors),
// Permission (how much the agent may do without asking), Model, and voice input.
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { BotSummary, ModelVendor, PermissionMode } from "@shipwith/core";
import { ChevronDown, Gauge, GitBranch, LayoutGrid, ListChecks, Mic, Paperclip, Plus, Route, Search, ShieldCheck, Sparkles, Target, X, type IconComponent } from "@/components/icons";
import { ServiceIcon, Sparkle } from "@/components/Brand";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { api, type GoogleStatus } from "../../lib/api";
import { liveModels, RECOMMENDED, VENDORS, vendorOf, type ModelChoice } from "../../lib/models";
import { actions, toast, useStore } from "../../lib/store";
import { Modal } from "../controls";
import { SupabaseMark } from "../MigrationCard";

/** What the toolbar can do to the composer it sits in. */
export interface ComposerControls {
  text: string;
  setText: (t: string) => void;
  attach: () => void;
  insert: (t: string) => void;
  setGoal: (g: string | null) => void;
}

const toolBtn = "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] text-foreground-2 transition-colors hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground";

async function updateBot(bot: BotSummary, patch: Partial<BotSummary>, ok?: string) {
  try {
    actions.upsertBot(await api.updateBot(bot.id, patch));
    if (ok) toast(ok);
  } catch (e) {
    toast((e as Error).message, "err");
  }
}

// ---------------------------------------------------------------- Add

let googleStatus: Promise<GoogleStatus | null> | null = null;

export function AddMenu({ bot, c, allowFiles }: { bot: BotSummary; c: ComposerControls; allowFiles: boolean }) {
  const supabase = useStore((s) => !!s.supabase?.configured);
  const [google, setGoogle] = useState<GoogleStatus | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);
  const load = (open: boolean) => {
    if (!open) return;
    googleStatus ??= api.google().catch(() => null);
    googleStatus.then(setGoogle);
  };
  const connectors: { name: string; sub: string; icon: ReactNode; on: boolean }[] = [
    { name: "Supabase", sub: "Query and migrate databases", icon: <SupabaseMark size={16} />, on: supabase },
    { name: "Gmail", sub: "Send email (asks you first)", icon: <ServiceIcon name="gmail" size={15} />, on: !!google?.gmail },
    { name: "Drive", sub: "Find and read files", icon: <ServiceIcon name="google-drive" size={15} />, on: !!google?.drive },
    { name: "Docs", sub: "Write and edit documents", icon: <ServiceIcon name="google-docs" size={15} />, on: !!google?.docs },
  ];
  return (
    <>
      <DropdownMenu onOpenChange={load}>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label="Add" className="group flex h-9 w-9 items-center justify-center rounded-full bg-muted text-foreground-2 transition-colors hover:bg-secondary hover:text-foreground data-[state=open]:bg-secondary">
            <Plus size={17} className="transition-transform duration-200 group-data-[state=open]:rotate-45" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" sideOffset={10} className="w-[340px] rounded-2xl p-1.5">
          <DropdownMenuLabel className="text-[12px] font-normal text-muted-foreground">Add</DropdownMenuLabel>
          {allowFiles && <Item icon={Paperclip} title="Files and images" onSelect={c.attach} />}
          <Item icon={Target} title="Goal" sub="Set a goal for faster results" onSelect={() => setGoalOpen(true)} />
          <Item icon={ListChecks} title="Plan mode" sub={bot.permission === "plan" ? "On: plans first" : "Manage complex tasks"} onSelect={() => updateBot(bot, { permission: bot.permission === "plan" ? "auto" : "plan" }, bot.permission === "plan" ? "Plan mode off" : `${bot.name} will propose a plan first`)} />
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-[12px] font-normal text-muted-foreground">Connectors</DropdownMenuLabel>
          {connectors.map((x) => (
            <DropdownMenuItem key={x.name} disabled={!x.on} onSelect={() => c.insert(`@${x.name} `)} className="gap-3 rounded-xl px-2.5 py-2">
              <span className="flex h-5 w-5 items-center justify-center">{x.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="text-[14px] font-medium text-foreground">{x.name}</span> <span className="text-[13px] text-muted-foreground">{x.on ? x.sub : "Connect it in the Marketplace"}</span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <GoalDialog open={goalOpen} onClose={() => setGoalOpen(false)} onSet={(g) => c.setGoal(g)} />
    </>
  );
}

function Item({ icon: Icon, title, sub, onSelect }: { icon: IconComponent; title: string; sub?: string; onSelect: () => void }) {
  return (
    <DropdownMenuItem onSelect={onSelect} className="gap-3 rounded-xl px-2.5 py-2">
      <Icon size={17} className="text-foreground-2" />
      <span className="min-w-0 flex-1">
        <span className="text-[14px] font-medium text-foreground">{title}</span> {sub && <span className="text-[13px] text-muted-foreground">{sub}</span>}
      </span>
    </DropdownMenuItem>
  );
}

function GoalDialog({ open, onClose, onSet }: { open: boolean; onClose: () => void; onSet: (g: string) => void }) {
  const [goal, setGoal] = useState("");
  useEffect(() => {
    if (open) setGoal("");
  }, [open]);
  const done = () => {
    if (!goal.trim()) return;
    onSet(goal.trim());
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Set a goal" width={460}>
      <div className="space-y-3">
        <p className="text-[13.5px] text-muted-foreground">Say what done looks like. It goes with your next message, so the agent aims at the outcome instead of the first step.</p>
        <textarea autoFocus className="input min-h-24 text-[14px]" placeholder="e.g. A pricing page that converts: one clear plan, FAQs, shipped to staging" value={goal} onChange={(e) => setGoal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && done()} />
        <div className="flex justify-end gap-2">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!goal.trim()} onClick={done}>Set goal</button>
        </div>
      </div>
    </Modal>
  );
}

/** The goal chip above the input, until the next message carries it. */
export function GoalChip({ goal, onClear }: { goal: string; onClear: () => void }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-brand-subtle py-1 pr-1.5 pl-2.5 text-[12.5px] text-foreground">
      <Target size={13} className="shrink-0 text-brand" />
      <span className="truncate">
        <span className="font-medium">Goal:</span> {goal}
      </span>
      <button type="button" onClick={onClear} aria-label="Clear goal" className="rounded-full p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground">
        <X size={12} />
      </button>
    </span>
  );
}

// ---------------------------------------------------------------- Permission

export const PERMISSIONS: Record<PermissionMode, { label: string; sub: string; icon: IconComponent }> = {
  auto: { label: "Auto", sub: "Asks only for risky actions", icon: Gauge },
  manual: { label: "Manual", sub: "Always asks before making a change", icon: GitBranch },
  plan: { label: "Plan mode", sub: "Proposes a plan before proceeding", icon: Route },
  bypass: { label: "Bypass all", sub: "Never asks; acts on its own", icon: ShieldCheck },
};

export function PermissionMenu({ bot }: { bot: BotSummary }) {
  const mode = bot.permission ?? "auto";
  const [confirm, setConfirm] = useState(false);
  const Current = PERMISSIONS[mode].icon;
  const choose = (m: PermissionMode) => {
    if (m === mode) return;
    if (m === "bypass") return setConfirm(true);
    updateBot(bot, { permission: m });
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className={cn(toolBtn, mode === "bypass" && "text-brand")} aria-label={`Permission: ${PERMISSIONS[mode].label}`}>
            <Current size={15} />
            <span className="hidden sm:inline">{PERMISSIONS[mode].label}</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" sideOffset={10} className="w-[300px] rounded-2xl p-1.5">
          <div className="flex items-center justify-between px-2 py-1.5 text-[12px] text-muted-foreground">
            <span>Permissions</span>
            <span className="text-tertiary">Auto Review always runs</span>
          </div>
          {(Object.keys(PERMISSIONS) as PermissionMode[]).map((m) => {
            const P = PERMISSIONS[m];
            return (
              <DropdownMenuItem key={m} onSelect={() => choose(m)} className={cn("gap-3 rounded-xl px-2.5 py-2", m === mode && "bg-accent")}>
                <P.icon size={17} className={m === "bypass" ? "text-brand" : "text-foreground-2"} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-medium text-foreground">{P.label}</span>
                  <span className="block text-[12.5px] text-muted-foreground">{P.sub}</span>
                </span>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      <Modal open={confirm} onClose={() => setConfirm(false)} title={`Let ${bot.name} act without asking?`} width={440}>
        <div className="space-y-4">
          <p className="text-[14px] text-foreground-2">
            With <span className="font-medium text-foreground">Bypass all</span>, {bot.name} sends email, deploys, runs migrations and other changes without waiting for you. Auto Review still blocks anything that looks like data leaving where it shouldn't.
          </p>
          <div className="flex justify-end gap-2">
            <button className="btn btn-ghost" onClick={() => setConfirm(false)}>Keep asking</button>
            <button
              className="btn btn-brand"
              onClick={() => {
                setConfirm(false);
                updateBot(bot, { permission: "bypass" }, `${bot.name} won't ask for approval`);
              }}
            >
              Bypass all
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------- Model

function VendorMark({ vendor, size = 15 }: { vendor: ModelVendor | "all"; size?: number }) {
  if (vendor === "anthropic") return <ServiceIcon name="claude" size={size} />;
  if (vendor === "openai") return <span className="text-foreground"><ServiceIcon name="openai" size={size} /></span>;
  if (vendor === "google") return <Sparkle size={size} id={`vm-${size}`} />;
  if (vendor === "all") return <LayoutGrid size={size} />;
  return <Sparkles size={size} />;
}

export function ModelMenu({ bot }: { bot: BotSummary }) {
  const [open, setOpen] = useState(false);
  const [vendor, setVendor] = useState<ModelVendor | "all">("all");
  const [q, setQ] = useState("");
  const [live, setLive] = useState<ModelChoice[]>([]);
  const current = bot.model ?? null;
  const label = RECOMMENDED.find((m) => m.id === current)?.label ?? live.find((m) => m.id === current)?.label ?? (current ? current.split("/").pop() : "Default model");
  useEffect(() => {
    if (open) liveModels().then(setLive);
    else setQ("");
  }, [open]);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const pool = needle ? [...RECOMMENDED, ...live.filter((m) => !RECOMMENDED.some((r) => r.id === m.id))] : RECOMMENDED;
    return pool.filter((m) => (vendor === "all" || vendorOf(m.id) === vendor) && (!needle || `${m.label} ${m.id}`.toLowerCase().includes(needle))).slice(0, 60);
  }, [q, live, vendor]);
  const pick = (id: string) => {
    setOpen(false);
    if (id !== current) updateBot(bot, { model: id }, `${bot.name} now runs on ${RECOMMENDED.find((m) => m.id === id)?.label ?? id}`);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={toolBtn} aria-label={`Model: ${label}`}>
          <span className="max-w-[130px] truncate">{label}</span>
          <ChevronDown size={13} className={cn("transition-transform", open && "rotate-180")} />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" sideOffset={10} className="flex h-[min(400px,60dvh)] w-[min(360px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl p-0">
        <div className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-border bg-card py-2">
          {VENDORS.map((v) => (
            <button key={v.id} type="button" title={v.label} aria-label={v.label} aria-pressed={vendor === v.id} onClick={() => setVendor(v.id)} className={cn("flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent", vendor === v.id && "bg-accent text-foreground")}>
              <VendorMark vendor={v.id} />
            </button>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <span className="text-[12px] text-muted-foreground">Models</span>
            <label className="ml-auto flex min-w-0 flex-1 items-center gap-1.5 text-muted-foreground">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Quick search" className="min-w-0 flex-1 bg-transparent text-right text-[13px] text-foreground outline-none placeholder:text-muted-foreground" />
              <Search size={13} />
            </label>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {list.map((m) => {
              const on = m.id === current;
              return (
                <button key={m.id} type="button" onClick={() => pick(m.id)} className={cn("flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-accent", on && "bg-accent")}>
                  <VendorMark vendor={vendorOf(m.id)} size={14} />
                  <span className="min-w-0 flex-1 truncate text-[14px]">{m.label}</span>
                  {m.tier && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{m.tier}</span>}
                  <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded-full border", on ? "border-foreground" : "border-strong")}>{on && <span className="h-2 w-2 rounded-full bg-foreground" />}</span>
                </button>
              );
            })}
            {list.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">{live.length ? "No model matches." : "Loading OpenRouter's catalogue…"}</p>}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------- Voice

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

function recognitionCtor(): (new () => Recognition) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Dictation into the composer, in the agent's language. Hidden where the browser can't. */
export function MicButton({ c, language }: { c: ComposerControls; language?: string }) {
  const Ctor = useMemo(recognitionCtor, []);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const base = useRef("");
  const textRef = useRef(c.text);
  textRef.current = c.text;
  useEffect(() => () => rec.current?.stop(), []);
  if (!Ctor) return null;
  const toggle = () => {
    if (listening) return rec.current?.stop();
    const r = new Ctor();
    r.lang = language && language !== "auto" ? language : navigator.language;
    r.continuous = true;
    r.interimResults = true;
    base.current = textRef.current ? `${textRef.current.replace(/\s+$/, "")} ` : "";
    r.onresult = (e) => {
      let said = "";
      for (let i = 0; i < e.results.length; i++) said += e.results[i][0].transcript;
      c.setText(base.current + said.trimStart());
    };
    r.onend = () => setListening(false);
    r.onerror = (e) => {
      setListening(false);
      if (e.error === "not-allowed" || e.error === "service-not-allowed") toast("Allow the microphone to dictate", "err");
    };
    rec.current = r;
    r.start();
    setListening(true);
  };
  return (
    <button type="button" onClick={toggle} aria-label={listening ? "Stop dictation" : "Dictate"} aria-pressed={listening} className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors", listening ? "bg-brand-subtle text-brand" : "text-foreground-2 hover:bg-accent hover:text-foreground")}>
      <AnimatePresence mode="wait" initial={false}>
        {listening ? (
          <motion.span key="bars" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex h-4 items-center gap-[2.5px]" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <motion.span key={i} className="w-[2.5px] rounded-full bg-current" animate={{ height: [4, 14, 6, 11, 4] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.12, ease: "easeInOut" }} />
            ))}
          </motion.span>
        ) : (
          <motion.span key="mic" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Mic size={18} />
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}
