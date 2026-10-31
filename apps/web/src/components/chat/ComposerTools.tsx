// The composer's toolbar for an agent chat: Add (files, goal, plan mode, connectors),
// Permission (how much the agent may do without asking), Model (the shared ModelPicker), and voice input.
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { modelLabel, type BotSummary, type PermissionMode } from "@shipwith/core";
import { Gauge, GitBranch, ListChecks, Mic, Paperclip, Plus, Route, ShieldCheck, Target, X, type IconComponent } from "@/components/icons";
import { IntegrationLogo } from "../IntegrationLogo";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { api, type ConnectionView, type GoogleStatus } from "../../lib/api";
import { SHARED_OPENROUTER } from "../../lib/connections";
import { botSelection, chatCapable } from "../../lib/connections.logic";
import { actions, toast, useStore } from "../../lib/store";
import { ModelPicker } from "./ModelPicker/ModelPicker";
import { usePickerSources } from "./ModelPicker/usePickerSources";
import { Modal } from "../controls";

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
    { name: "Supabase", sub: "Query and migrate databases", icon: <IntegrationLogo name="supabase" size={16} />, on: supabase },
    { name: "Gmail", sub: "Send email (asks you first)", icon: <IntegrationLogo name="gmail" size={16} />, on: !!google?.gmail },
    { name: "Drive", sub: "Find and read files", icon: <IntegrationLogo name="google-drive" size={16} />, on: !!google?.drive },
    { name: "Docs", sub: "Write and edit documents", icon: <IntegrationLogo name="google-docs" size={16} />, on: !!google?.docs },
  ];
  return (
    <>
      <DropdownMenu onOpenChange={load}>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label="Add" className="group flex h-9 w-9 items-center justify-center rounded-full bg-muted text-foreground-2 transition-colors hover:bg-secondary hover:text-foreground data-[state=open]:bg-secondary">
            <Plus size={17} className="transition-transform duration-200 group-data-[state=open]:rotate-45" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" sideOffset={10} collisionPadding={12} className="w-[min(340px,calc(100vw-24px))] rounded-2xl p-1.5">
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
  auto: { label: "Auto", sub: "Runs safe actions; asks before risky ones like deletes, pushes and deploys", icon: Gauge },
  manual: { label: "Manual", sub: "Asks before every tool call", icon: GitBranch },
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
        <DropdownMenuContent side="top" align="start" sideOffset={10} collisionPadding={12} className="w-[min(300px,calc(100vw-24px))] rounded-2xl p-1.5">
          <div className="flex items-center justify-between px-2 py-1.5 text-[12px] text-muted-foreground">
            <span>Permissions</span>
            <span className="text-tertiary">Catastrophic commands never run</span>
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
            With <span className="font-medium text-foreground">Bypass all</span>, {bot.name} sends email, deploys, runs migrations and other changes without waiting for you. Only catastrophic commands, like wiping the disk, are still blocked.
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

/**
 * The bot's model, in the shared picker, with its traits (effort…). The bot keeps the connection
 * and model as a ModelSelection, so any api connection works, a second account of one vendor
 * included. Agents other than Claude Code are listed but disabled: chat doesn't run on them yet.
 * Chat history is shipwith's own, so a bot may switch connections between turns: no lock here.
 */
export function BotModelPicker({ bot }: { bot: BotSummary }) {
  const unusable = useCallback((c: ConnectionView) => (chatCapable(c) ? null : `Chat doesn't run on ${c.label} yet`), []);
  const { sources, loading, failed } = usePickerSources(unusable);
  const value = useMemo(() => botSelection(bot, sources.map((s) => s.conn)), [bot, sources]);
  return (
    <ModelPicker
      sources={sources}
      value={value}
      traits
      loading={loading}
      failed={failed}
      placeholder={bot.model ? modelLabel(bot.model) : "Default model"}
      onChange={([sel]) => {
        const source = sources.find((s) => s.conn.id === sel?.connectionId);
        if (!sel || !source || JSON.stringify(sel) === JSON.stringify(value[0] ?? null)) return;
        const name = source.models?.find((m) => m.id === sel.model)?.label ?? modelLabel(sel.model);
        // The server's shared OpenRouter key isn't a connection of the account's: it's named by provider.
        const patch = source.conn.id === SHARED_OPENROUTER ? { model: sel.model, provider: "openrouter" as const } : { modelSelection: sel };
        void updateBot(bot, patch, `${bot.name} now runs on ${name} via ${source.conn.label}`);
      }}
    />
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
