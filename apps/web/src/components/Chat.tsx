import {
  Activity,
  Archive,
  Layers,
  ArrowUp,
  Bell,
  Bot as BotIcon,
  Brain,
  CalendarClock,
  Check,
  ChevronRight,
  Clock,
  FileText,
  FolderOpen,
  Globe,
  ImagePlus,
  PanelRight,
  Search,
  Send,
  Sparkles,
  Square,
  SquareKanban,
  Terminal,
  Users,
  Webhook,
  Wrench,
  X,
} from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { isWidgetData, type Approval, type Attachment, type BotSummary, type MigrationView, type RunRecord, type SupabaseStatus, type ToolCall, type WidgetData } from "@shipwith/core";
import type { Entry } from "../lib/api";
import { api } from "../lib/api";
import { ACCEPTED_IMAGES, prepareImage } from "../lib/images";
import { actions, freshIds, toast, useStore } from "../lib/store";
import { EmailCard } from "./EmailCard";
import { MigrationCard, SupabaseMark, SupabaseStatusLine } from "./MigrationCard";
import { liquidSpring, materialize } from "../lib/motion";
import { Markdown } from "./Markdown";
import { RunReceipt, WidgetActions, WidgetView } from "./widgets";
import { Avatar, clock, LiquidButton, statusColor, statusLabel, Thinking } from "./ui";

// ---------------------------------------------------------------- helpers

function args(c: ToolCall): Record<string, any> {
  try {
    return JSON.parse(c.function.arguments || "{}");
  } catch {
    return {};
  }
}

const TOOL: Record<string, { label: string; verb: string; icon: ReactNode }> = {
  shell: { label: "Ran a command", verb: "run a command", icon: <Terminal size={13} strokeWidth={2.6} /> },
  read_file: { label: "Read a file", verb: "read a file", icon: <FileText size={13} /> },
  write_file: { label: "Wrote a file", verb: "write a file", icon: <FileText size={13} /> },
  list_files: { label: "Listed files", verb: "list files", icon: <FolderOpen size={13} /> },
  web_fetch: { label: "Read a web page", verb: "read a web page", icon: <Globe size={13} /> },
  browser: { label: "Used the browser", verb: "use the browser", icon: <Globe size={13} /> },
  http_request: { label: "Called an API", verb: "call an API", icon: <Globe size={13} /> },
  memory_search: { label: "Searched memory", verb: "search memory", icon: <Brain size={13} /> },
  memory_write: { label: "Saved to memory", verb: "save to memory", icon: <Brain size={13} /> },
  tool_search: { label: "Found tools", verb: "find tools", icon: <Search size={13} /> },
  spawn_subagent: { label: "Delegated to a sub-agent", verb: "delegate to a sub-agent", icon: <Users size={13} /> },
  send_to_bot: { label: "Messaged a teammate", verb: "message a teammate", icon: <BotIcon size={13} /> },
  create_routine: { label: "Scheduled a routine", verb: "schedule a routine", icon: <CalendarClock size={13} /> },
  list_routines: { label: "Checked routines", verb: "check routines", icon: <CalendarClock size={13} /> },
  delete_routine: { label: "Removed a routine", verb: "remove a routine", icon: <CalendarClock size={13} /> },
  save_skill: { label: "Saved a skill", verb: "save a skill", icon: <Sparkles size={13} /> },
  load_skill: { label: "Loaded a skill", verb: "load a skill", icon: <Sparkles size={13} /> },
  show_widget: { label: "Showed a widget", verb: "show a widget", icon: <Layers size={13} /> },
};
const toolMeta = (name: string) => TOOL[name] ?? { label: name, verb: `use ${name}`, icon: <Wrench size={13} /> };

function toolSummary(c: ToolCall): string {
  const a = args(c);
  switch (c.function.name) {
    case "shell":
      return a.command;
    case "read_file":
    case "write_file":
    case "list_files":
      return a.path ?? "/workspace";
    case "web_fetch":
    case "browser":
    case "http_request":
      return a.url;
    case "memory_write":
      return a.content;
    case "memory_search":
    case "tool_search":
      return a.query;
    case "spawn_subagent":
      return a.task;
    case "send_to_bot":
      return `@${a.handle}: ${a.text}`;
    case "create_routine":
      return `${a.name} · ${a.cron}`;
    default:
      return Object.values(a).join(" · ");
  }
}

const WAKE: Record<string, { icon: ReactNode; label: (e: Entry) => string }> = {
  routine: { icon: <Clock size={12} strokeWidth={2.5} />, label: () => "Routine fired" },
  webhook: { icon: <Webhook size={12} strokeWidth={2.5} />, label: () => "Webhook received" },
  bot_message: { icon: <BotIcon size={12} strokeWidth={2.5} />, label: (e) => `Message from @${e.author}` },
  heartbeat: { icon: <Bell size={12} strokeWidth={2.5} />, label: () => "Heartbeat" },
  task: { icon: <SquareKanban size={12} strokeWidth={2.5} />, label: () => "Task from the board" },
};

const SURFACE_LABEL: Record<string, string> = { telegram: "Telegram", slack: "Slack", cli: "Terminal", api: "API" };

const spring = { type: "spring" as const, stiffness: 420, damping: 34, mass: 0.8 };

// ---------------------------------------------------------------- pieces

function ToolChip({ call, result }: { call: ToolCall; result?: Entry }) {
  const [open, setOpen] = useState(false);
  const meta = toolMeta(call.function.name);
  const pending = !result;
  return (
    <div>
      <button onClick={() => setOpen((v) => !v)} className="group inline-flex max-w-full items-center gap-2 rounded-full bg-muted py-1 pr-2.5 pl-1 text-left text-[13px] inset-ring inset-ring-border transition-colors hover:bg-secondary">
        <span className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full ${pending ? "bg-secondary text-foreground" : "bg-primary text-primary-foreground"}`}>
          {pending ? <span className="spin block h-2.5 w-2.5 rounded-full border-[1.5px] border-foreground border-t-transparent" /> : meta.icon}
        </span>
        <span className="shrink-0 font-medium tracking-[-0.015em]">{meta.label}</span>
        <span className="truncate font-mono text-[12px] text-muted-foreground">{toolSummary(call)}</span>
        <ChevronRight size={14} className={`shrink-0 text-tertiary transition-transform duration-300 ${open ? "rotate-90" : ""}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
            <div className="grouped mt-2 mb-1 ml-1">
              <pre className="max-h-48 overflow-auto p-3 font-mono text-[12px] whitespace-pre-wrap text-foreground-2">{JSON.stringify(args(call), null, 2)}</pre>
              {result && <pre className="max-h-64 overflow-auto p-3 font-mono text-[12px] whitespace-pre-wrap text-muted-foreground">{result.text}</pre>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function ApprovalCard({ approval, compact }: { approval: Approval; compact?: boolean }) {
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const bot = useStore((s) => s.bots[approval.botId]);
  const remaining = Math.max(0, approval.expiresAt - Date.now());
  const decide = async (d: "approve" | "reject") => {
    setBusy(d);
    try {
      await actions.decide(approval, d);
    } finally {
      setBusy(null);
    }
  };
  const meta = toolMeta(approval.tool);
  return (
    <motion.div layout initial={{ opacity: 0, scale: 0.97, y: 6 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={spring} className="overflow-hidden rounded-xl bg-card shadow-flyout">
      <div className="flex items-start gap-3 p-4 pb-3">
        {compact || !bot ? (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.35)]">
            <Bell size={17} strokeWidth={2.4} />
          </span>
        ) : (
          <Avatar emoji={bot.emoji} color={bot.color} size={36} />
        )}
        <div className="min-w-0 flex-1">
          <div className="text-[16px] leading-tight font-semibold tracking-[-0.02em]">{compact ? `Allow ${bot?.name ?? "this bot"} to ${meta.verb}?` : `${bot?.name ?? "A bot"} wants to ${meta.verb}`}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground">
            <span className="chip h-5 font-mono text-[11px]">{approval.tool}</span>
            {approval.unattended && <span>Expires in {Math.ceil(remaining / 60000)} min</span>}
          </div>
          <pre className="mt-3 max-h-40 overflow-auto rounded-xl bg-muted p-3 font-mono text-[12.5px] whitespace-pre-wrap">
            {approval.tool === "shell" ? String(approval.args.command) : JSON.stringify(approval.args, null, 2)}
          </pre>
          <p className="mt-2.5 flex items-start gap-1.5 text-[13px] text-muted-foreground">
            <Sparkles size={13} className="mt-0.5 shrink-0 text-foreground-2" />
            <span>
              <span className="font-semibold text-foreground-2">Auto Review</span> · {approval.reason}
            </span>
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 px-4 pb-4">
        <button className="btn btn-outline h-10" disabled={!!busy} onClick={() => decide("reject")}>
          <X size={16} strokeWidth={2.5} /> Don't Allow
        </button>
        <button className="btn btn-primary h-10" disabled={!!busy} onClick={() => decide("approve")}>
          <Check size={16} strokeWidth={2.5} /> {busy === "approve" ? "Allowing…" : "Allow"}
        </button>
      </div>
    </motion.div>
  );
}

function BotHeader({ bot, onTogglePanel, panelOpen }: { bot: BotSummary; onTogglePanel: () => void; panelOpen: boolean }) {
  const run = useStore((s) => s.runs[bot.id]);
  const active = run && ["queued", "running", "waiting_approval"].includes(run.status);
  useEffect(() => {
    if (!run) actions.loadLatestRun(bot.id).catch(() => {});
  }, [bot.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start gap-1.5 p-3 pl-16 sm:gap-2 md:pl-4">
      <div className="glass lens pointer-events-auto flex min-w-0 items-center gap-2.5 rounded-full py-1.5 pr-4 pl-1.5">
        <Avatar emoji={bot.emoji} color={bot.color} size={32} />
        <div className="relative min-w-0">
          <h1 className="truncate text-[15px] leading-tight font-semibold tracking-[-0.02em]">{bot.name}</h1>
          <div className="flex items-center gap-1.5 text-[12px] leading-tight text-muted-foreground">
            <span className={`h-1.5 w-1.5 rounded-full ${bot.status === "working" ? "orb-pulse" : ""}`} style={{ background: statusColor(bot.status), color: statusColor(bot.status) }} />
            {statusLabel(bot.status)}
            {run?.usage?.cost ? <span className="hidden sm:inline">· ${run.usage.cost.toFixed(4)}</span> : null}
          </div>
        </div>
      </div>
      <div className="flex-1" />
      <div className="pointer-events-auto">
        <LiquidButton to={`/app/bot/${bot.id}/context`} className="btn-glass h-11 w-11 px-0 text-[14px] sm:w-auto sm:px-4" title="See what fills this bot's context window" aria-label="Context">
          <Layers size={14} /> <span className="hidden sm:inline">Context</span>
        </LiquidButton>
      </div>
      {run && (
        <div className="pointer-events-auto">
          <LiquidButton to={`/app/bot/${bot.id}/run/${run.id}`} className="btn-glass h-11 w-11 px-0 text-[14px] sm:w-auto sm:px-4" title={active ? "Watch this run's trace live" : "See where the last run's time and money went"} aria-label="Trace">
            <Activity size={14} /> <span className="hidden sm:inline">Trace</span>
          </LiquidButton>
        </div>
      )}
      <AnimatePresence>
        {active && (
          <motion.div key="stop" {...materialize} className="pointer-events-auto">
            <LiquidButton className="btn-glass h-11 w-11 px-0 text-[14px] sm:w-auto sm:px-4" onClick={() => api.cancelRun(bot.id, run.id)} title="Stop the current run" aria-label="Stop">
              <Square size={12} fill="currentColor" /> <span className="hidden sm:inline">Stop</span>
            </LiquidButton>
          </motion.div>
        )}
      </AnimatePresence>
      <span className="pointer-events-auto">
        <LiquidButton className={`btn-icon h-11 w-11 ${panelOpen ? "btn-primary" : "btn-glass"}`} onClick={onTogglePanel} aria-label="Bot details" title="Bot details">
          <PanelRight size={18} />
        </LiquidButton>
      </span>
    </header>
  );
}

// ---------------------------------------------------------------- feed

type Row =
  | { kind: "user"; entry: Entry }
  | { kind: "wake"; entry: Entry }
  | { kind: "assistant"; entry: Entry; bot: BotSummary }
  | { kind: "send"; entry: Entry; text: string; bot: BotSummary }
  | { kind: "tools"; key: string; calls: { call: ToolCall; result?: Entry; approval?: Approval }[] }
  /** Supabase schema / dry-run / query calls in a row collapse into one status line that updates in place. */
  | { kind: "supabase"; key: string; call: ToolCall; result?: Entry; botId: string }
  | { kind: "migration"; call: ToolCall; result?: Entry; approval?: Approval }
  | { kind: "email"; call: ToolCall; result?: Entry; approval?: Approval; bot: BotSummary }
  /** A widget: one the agent showed (show_widget) or the app posted (/trace, compaction). */
  | { kind: "widget"; key: string; data: WidgetData; botId: string; label?: string; runId: string | null }
  | { kind: "note"; entry: Entry };

const SUPABASE_STATUS_TOOLS = new Set(["supabase_schema", "supabase_dry_run", "supabase_query"]);

function buildRows(entries: Entry[], bot: BotSummary, approvals: Approval[]): Row[] {
  const results = new Map<string, Entry>();
  for (const e of entries) if (e.kind === "tool_result" && e.toolCallId) results.set(e.toolCallId, e);
  const rows: Row[] = [];
  for (const e of entries) {
    if (e.kind === "user") {
      if (e.wake && e.wake.kind !== "user_message") rows.push({ kind: "wake", entry: e });
      else rows.push({ kind: "user", entry: e });
    } else if (e.kind === "assistant") {
      if (e.text.trim()) rows.push({ kind: "assistant", entry: e, bot });
    } else if (e.kind === "tool_call") {
      if (e.text.trim() && e.visible) rows.push({ kind: "assistant", entry: e, bot });
      // tool_search is plumbing (loading tools), not something the user needs to see.
      for (const c of (e.toolCalls ?? []).filter((c) => c.function.name !== "send_to_user" && c.function.name !== "tool_search")) {
        const last = rows[rows.length - 1];
        const result = results.get(c.id);
        const approval = approvals.find((a) => a.toolCallId === c.id);
        if (SUPABASE_STATUS_TOOLS.has(c.function.name)) {
          if (last?.kind === "supabase") Object.assign(last, { call: c, result });
          else rows.push({ kind: "supabase", key: `${e.id}-sb`, call: c, result, botId: bot.id });
        } else if (c.function.name === "supabase_apply_migration") rows.push({ kind: "migration", call: c, result, approval });
        else if (c.function.name === "gmail_send") rows.push({ kind: "email", call: c, result, approval, bot });
        else if (c.function.name === "show_widget" && isWidgetData(result?.data)) rows.push({ kind: "widget", key: c.id, data: result.data, botId: bot.id, runId: e.runId ?? null });
        else if (last?.kind === "tools") last.calls.push({ call: c, result, approval });
        else rows.push({ kind: "tools", key: `${e.id}-${c.id}`, calls: [{ call: c, result, approval }] });
      }
      for (const c of e.toolCalls ?? []) if (c.function.name === "send_to_user") rows.push({ kind: "send", entry: e, text: String(args(c).text ?? ""), bot });
    } else if (e.kind === "system_note") {
      if (isWidgetData(e.data)) rows.push({ kind: "widget", key: e.id, data: e.data, botId: bot.id, label: e.text, runId: e.runId ?? null });
      else rows.push({ kind: "note", entry: e });
    }
  }
  return rows;
}

const rowKey = (r: Row) => (r.kind === "tools" || r.kind === "supabase" || r.kind === "widget" ? r.key : r.kind === "migration" || r.kind === "email" ? r.call.id : r.kind === "send" ? `${r.entry.id}-send` : r.entry.id);

/** The Supabase project a call targets, for "Reading acme-prod's schema" before the result names it. */
function useSupabaseName(call: ToolCall, botId: string | undefined): string | null {
  const projects = useStore((s) => s.supabase?.projects ?? []);
  const linked = useStore((s) => {
    const pid = botId ? s.bots[botId]?.projectId : null;
    return pid ? (s.projects.find((p) => p.id === pid)?.supabaseRef ?? null) : null;
  });
  const named = args(call).project as string | undefined;
  const p = projects.find((x) => x.ref === named || x.name === named) ?? projects.find((x) => x.ref === linked) ?? (projects.length === 1 ? projects[0] : null);
  return p?.name ?? named ?? null;
}

function SupabaseRow({ call, result, botId }: { call: ToolCall; result?: Entry; botId?: string }) {
  const name = useSupabaseName(call, botId);
  const on = name ?? "the database";
  const pending = result
    ? null
    : call.function.name === "supabase_schema"
      ? `Reading ${name ? `${name}'s` : "the"} schema`
      : call.function.name === "supabase_dry_run"
        ? `Dry-running it on ${on}`
        : `Querying ${on}`;
  const status = (result?.data as SupabaseStatus | undefined) ?? (result ? { kind: "supabase-status" as const, project: { ref: "", name: on }, ok: !/fail|error/i.test(result.text.slice(0, 80)), text: result.text.split("\n")[0].slice(0, 90) } : null);
  return <SupabaseStatusLine status={status} pending={pending} />;
}

function MigrationRow({ call, result, approval }: { call: ToolCall; result?: Entry; approval?: Approval }) {
  const progress = useStore((s) => s.progress[call.id]) as MigrationView | undefined;
  // Cards that start while we watch play back live; ones loaded from history render finished.
  const live = useRef(!result).current;
  const view = (result?.data as MigrationView | undefined) ?? progress;
  if (approval) return <ApprovalCard approval={approval} compact />;
  if (!view) return result ? <ToolChip call={call} result={result} /> : <SupabaseStatusLine status={null} pending="Preparing the migration" />;
  return <MigrationCard view={view} live={live} />;
}

/** Words of a reply that arrived while you watched fade in out of a blur, one after another. */
function RevealMarkdown({ text, reveal, className }: { text: string; reveal: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !reveal || done.current) return;
    done.current = true;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    let i = 0;
    for (const node of nodes) {
      const frag = document.createDocumentFragment();
      for (const part of node.data.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) frag.append(part);
        else {
          const span = document.createElement("span");
          span.className = "blur-word";
          span.style.animationDelay = `${Math.min(i++ * 32, 1600)}ms`;
          span.textContent = part;
          frag.append(span);
        }
      }
      node.replaceWith(frag);
    }
  }, [reveal]);
  return (
    <div ref={ref}>
      <Markdown text={text} className={className} />
    </div>
  );
}

const MENTION_STYLE: Record<string, string> = { Supabase: "bg-success-subtle text-success" };

/** "@Supabase" in a sent message becomes a chip. */
function WithMentions({ text }: { text: string }) {
  const parts = text.split(/(@(?:Supabase|Google|Gmail|Drive|Docs)\b)/);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <span key={i} className={`rounded-sm px-1.5 py-[1px] font-medium ${MENTION_STYLE[p.slice(1)] ?? "bg-secondary"}`}>
            {p.slice(1)}
          </span>
        ) : (
          p
        ),
      )}
    </>
  );
}

function RowView({ row }: { row: Row }) {
  switch (row.kind) {
    case "user":
      return (
        <div className="flex justify-end">
          <div className="flex max-w-[min(82%,600px)] flex-col items-end">
            {row.entry.attachments?.length ? <AttachmentGrid attachments={row.entry.attachments} /> : null}
            {row.entry.text && (
              <div className="bubble-me px-4 py-2.5 text-[16px] leading-[1.38] tracking-[-0.018em] whitespace-pre-wrap">
                <WithMentions text={row.entry.text} />
              </div>
            )}
            <div className="mt-1 pr-2 text-[11px] font-medium text-muted-foreground">
              {row.entry.surface && SURFACE_LABEL[row.entry.surface] ? `via ${SURFACE_LABEL[row.entry.surface]} · ` : ""}
              {clock(row.entry.createdAt)}
            </div>
          </div>
        </div>
      );
    case "wake": {
      const w = WAKE[row.entry.wake!.kind] ?? WAKE.heartbeat;
      return (
        <div className="flex justify-center">
          <div className="inline-flex max-w-full items-center gap-2 rounded-full bg-muted py-1 pr-3 pl-1 text-[12.5px] inset-ring inset-ring-border">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">{w.icon}</span>
            <span className="shrink-0 font-semibold">{w.label(row.entry)}</span>
            <span className="truncate text-muted-foreground">{row.entry.text.replace(/^Routine "[^"]+" fired\.\s*/, "").replace(/^Task: /, "").split("\n")[0]}</span>
            <span className="shrink-0 text-tertiary">{clock(row.entry.createdAt)}</span>
          </div>
        </div>
      );
    }
    case "assistant":
    case "send":
      return (
        <div className="flex gap-3">
          <Avatar emoji={row.bot.emoji} color={row.bot.color} size={30} />
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="mb-1 flex items-center gap-2 text-[13px]">
              <span className="font-semibold tracking-[-0.015em]">{row.bot.name}</span>
              {row.kind === "send" && (
                <span className="inline-flex h-5 items-center gap-1 rounded-full px-2 font-mono text-[10px] font-medium tracking-[0.04em] text-foreground-2 uppercase inset-ring inset-ring-strong">
                  <Send size={9} strokeWidth={2.6} /> Sent to you
                </span>
              )}
              <span className="text-[12px] text-tertiary">{clock(row.entry.createdAt)}</span>
            </div>
            {row.kind === "send" ? (
              <div className="bubble-them inline-block max-w-full px-4 py-2.5">
                <Markdown text={row.text} />
              </div>
            ) : (
              <RevealMarkdown text={row.entry.text} reveal={freshIds.has(row.entry.id)} className={!row.entry.visible ? "opacity-60" : ""} />
            )}
          </div>
        </div>
      );
    case "tools":
      return (
        <div className="space-y-1.5 pl-[42px]">
          {row.calls.map((c) => (
            <div key={c.call.id}>
              <ToolChip call={c.call} result={c.result} />
              {c.approval && (
                <div className="my-3 max-w-[560px]">
                  <ApprovalCard approval={c.approval} compact />
                </div>
              )}
            </div>
          ))}
        </div>
      );
    case "supabase":
      return (
        <div className="pl-[42px]">
          <SupabaseRow call={row.call} result={row.result} botId={row.botId} />
        </div>
      );
    case "email":
      return (
        <div className="pl-[42px]">
          <EmailCard call={row.call} result={row.result} approval={row.approval} agent={row.bot.name} />
        </div>
      );
    case "migration":
      return (
        <div className="pl-[42px]">
          <MigrationRow call={row.call} result={row.result} approval={row.approval} />
        </div>
      );
    case "widget":
      return (
        <div className="min-w-0 space-y-2 pl-[42px] max-sm:pl-0">
          {row.label && row.data.reason !== "asked" && (
            <div className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
              {row.data.reason === "compaction" ? <Archive size={12} /> : <Layers size={12} />} {row.label}
            </div>
          )}
          <WidgetView botId={row.botId} data={row.data} />
        </div>
      );
    case "note":
      return <div className="mx-auto max-w-md rounded-2xl bg-muted px-4 py-2.5 text-center text-[13px] text-muted-foreground">{row.entry.text}</div>;
  }
}

const SUGGESTIONS = [
  { icon: <Sparkles size={15} />, text: "What can you do for me?" },
  { icon: <CalendarClock size={15} />, text: "Every weekday at 9am, send me a short briefing" },
  { icon: <Globe size={15} />, text: "Research the best note-taking apps and summarise" },
  { icon: <Brain size={15} />, text: "Remember that I prefer concise answers" },
];

export function ChatView({ bot, panelOpen, onTogglePanel }: { bot: BotSummary; panelOpen: boolean; onTogglePanel: () => void }) {
  const entries = useStore((s) => s.messages[bot.id]);
  const approvals = useStore((s) => s.approvals);
  const activity = useStore((s) => s.activity[bot.id]);
  const needsKey = useStore((s) => s.me?.openrouter && !s.me.openrouter.connected);
  const supabaseOn = useStore((s) => !!s.supabase?.configured);
  const project = useStore((s) => (bot.projectId ? s.projects.find((p) => p.id === bot.projectId) : undefined));
  const mentions = useMemo<Mention[]>(() => (supabaseOn ? [{ name: "Supabase", description: "Databases, auth and storage", icon: <SupabaseMark size={17} /> }] : []), [supabaseOn]);
  const scroller = useRef<HTMLDivElement>(null);
  const [stick, setStick] = useState(true);

  useEffect(() => {
    if (!entries) actions.loadMessages(bot.id).catch(() => {});
  }, [bot.id, entries]);
  useEffect(() => {
    actions.markRead(bot.id);
  }, [bot.id, entries?.length]);

  const rows = useMemo(() => buildRows(entries ?? [], bot, approvals), [entries, bot, approvals]);
  // Run receipts: each run's record, loaded once and kept current by run.status events.
  const liveRun = useStore((s) => s.runs[bot.id]);
  const [runs, setRuns] = useState<Record<string, RunRecord>>({});
  useEffect(() => {
    setRuns({});
    api.runs(bot.id, 50).then((list) => setRuns(Object.fromEntries(list.map((r) => [r.id, r])))).catch(() => {});
  }, [bot.id]);
  useEffect(() => {
    if (liveRun) setRuns((m) => ({ ...m, [liveRun.id]: liveRun }));
  }, [liveRun]);
  /** The row each run's receipt sits under: its last message in the feed. */
  const receiptAt = useMemo(() => {
    const at = new Map<number, string>();
    const seen = new Set<string>();
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i];
      const runId = r.kind === "widget" ? r.runId : r.kind === "assistant" || r.kind === "send" || r.kind === "note" ? r.entry.runId : null;
      if (runId && !seen.has(runId) && !(r.kind === "widget" && r.data.reason === "command")) {
        seen.add(runId);
        at.set(i, runId);
      }
    }
    return at;
  }, [rows]);
  const widgetActions = useMemo(() => ({ botId: bot.id, ask: (text: string) => actions.send(bot.id, text) }), [bot.id]);
  const commands = useMemo<Command[]>(
    () => [
      { name: "trace", description: "Where the latest run's time and money went", icon: <Activity size={16} />, run: () => api.postWidget(bot.id, "trace").catch((e) => toast((e as Error).message, "err")) },
      { name: "context", description: "What fills the context window right now", icon: <Layers size={16} />, run: () => api.postWidget(bot.id, "context").catch((e) => toast((e as Error).message, "err")) },
    ],
    [bot.id],
  );
  const orphanApprovals = approvals.filter((a) => a.botId === bot.id && !(entries ?? []).some((e) => e.toolCalls?.some((c) => c.id === a.toolCallId)));

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick) el.scrollTop = el.scrollHeight;
  }, [rows.length, activity, stick, entries]);
  // Content can grow without new entries (a live migration card, images loading): keep pinned.
  const content = useRef<HTMLDivElement>(null);
  const stickRef = useRef(stick);
  stickRef.current = stick;
  useEffect(() => {
    const el = scroller.current;
    if (!el || !content.current) return;
    const ro = new ResizeObserver(() => stickRef.current && (el.scrollTop = el.scrollHeight));
    ro.observe(content.current);
    return () => ro.disconnect();
  }, []);

  const onScroll = async () => {
    const el = scroller.current;
    if (!el) return;
    setStick(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
    if (el.scrollTop < 40 && entries?.length) {
      const h = el.scrollHeight;
      const n = await actions.loadOlder(bot.id);
      if (n) requestAnimationFrame(() => (el.scrollTop = el.scrollHeight - h));
    }
  };

  const working = bot.status === "working";
  const stepLabel =
    activity?.step === "tool"
      ? `Using ${activity.detail}`
      : activity?.step === "reviewing"
        ? `Auto Review is checking ${activity.detail}`
        : activity?.step === "subagent"
          ? "A sub-agent is working"
          : activity?.step === "compacted"
            ? "Tidying up its memory"
            : undefined;

  return (
    <div className="relative flex h-full min-w-0 flex-1 flex-col">
      <BotHeader bot={bot} onTogglePanel={onTogglePanel} panelOpen={panelOpen} />
      <div ref={scroller} onScroll={onScroll} className="scroll-edge flex-1 overflow-y-auto">
        <div ref={content} className="mx-auto w-full max-w-[760px] space-y-5 px-4 pt-24 pb-40 sm:px-6">
          {entries && rows.length === 0 && (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex flex-col items-center pt-[6vh] text-center">
              <Avatar emoji={bot.emoji} color={bot.color} size={88} />
              <h2 className="mt-6 text-[34px] leading-[41px] font-bold tracking-[-0.03em]">{bot.name}</h2>
              <p className="mt-2 max-w-md text-[17px] leading-[22px] text-muted-foreground">{bot.role.split("\n")[0] || "Your always-on teammate. Give it a job and it keeps working after you close the tab."}</p>
              <div className="mt-9 grid w-full max-w-xl gap-2.5 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <motion.button
                    key={s.text}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.97 }}
                    transition={spring}
                    onClick={() => actions.send(bot.id, s.text)}
                    className="glass flex items-start gap-3 rounded-2xl p-3.5 text-left text-[15px] leading-snug tracking-[-0.015em]"
                  >
                    <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      {s.icon}
                    </span>
                    <span className="relative pt-1">{s.text}</span>
                  </motion.button>
                ))}
              </div>
            </motion.div>
          )}
          {!entries && (
            <div className="pt-20 text-center">
              <Thinking />
            </div>
          )}
          <WidgetActions.Provider value={widgetActions}>
            <AnimatePresence initial={false}>
              {rows.map((r, i) => {
                const runId = receiptAt.get(i);
                const run = runId ? runs[runId] : undefined;
                return (
                  <motion.div key={rowKey(r)} layout="position" initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={spring}>
                    <RowView row={r} />
                    {run && (
                      <div className="mt-1.5 pl-[42px] max-sm:pl-0">
                        <RunReceipt key={run.id} botId={bot.id} run={run} />
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </WidgetActions.Provider>
          {orphanApprovals.map((a) => (
            <ApprovalCard key={a.id} approval={a} />
          ))}
          <AnimatePresence>
            {working && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring} className="flex items-center gap-3">
                <Avatar emoji={bot.emoji} color={bot.color} size={30} />
                <Thinking label={stepLabel} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
      <Composer
        key={bot.id}
        allowImages
        mentions={mentions}
        commands={commands}
        placeholder={mentions.length ? "Ask anything, @ for connectors, / for views" : `Message ${bot.name}, or / for views`}
        chip={
          project && (
            <Link to={`/app/project/${project.id}`} className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[12.5px] text-foreground-2 inset-ring inset-ring-border hover:text-foreground">
              <FolderOpen size={13} /> {project.name}
            </Link>
          )
        }
        onSend={(t, attachments) => actions.send(bot.id, t, attachments)}
        hint={working ? "Working — new messages join the current run" : undefined}
        notice={
          needsKey && (
            <Link to="/app/connect" className="glass flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-[13px] hover:text-foreground">
              <span className="text-foreground-2">Connect your OpenRouter key so {bot.name} can reply.</span>
              <span className="shrink-0 font-medium">Connect →</span>
            </Link>
          )
        }
      />
    </div>
  );
}

export interface Mention {
  name: string;
  description: string;
  icon: ReactNode;
}

/** A "/" command: runs in the app, no message is sent. */
export interface Command {
  name: string;
  description: string;
  icon: ReactNode;
  run: () => void;
}

/** Text with complete @Mentions (and the one being typed) in the mention colour. */
function renderMentions(text: string, mentions: Mention[]): ReactNode[] {
  const names = mentions.map((m) => m.name).join("|");
  return text.split(new RegExp(`(@(?:${names})\\b|@\\w*$)`)).map((p, i) =>
    i % 2 ? (
      <span key={i} className="text-brand">
        {p}
      </span>
    ) : (
      <span key={i}>{p}</span>
    ),
  );
}

/** Floating glass composer. */
type Pending = { key: string; preview: string; attachment?: Attachment; error?: string };

/** Images attached to a message, shown above its bubble. Each opens full size in a new tab. */
function AttachmentGrid({ attachments }: { attachments: Attachment[] }) {
  return (
    <div className={`mb-1 grid gap-1.5 ${attachments.length > 1 ? "grid-cols-2" : ""}`}>
      {attachments.map((a) => (
        <a key={a.id} href={a.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-2xl bg-muted shadow-card">
          <img src={a.url} alt={a.name} loading="lazy" width={a.width} height={a.height} className="max-h-[280px] w-full object-cover" />
        </a>
      ))}
    </div>
  );
}

export function Composer({
  placeholder,
  onSend,
  hint,
  notice,
  allowImages = false,
  mentions = [],
  commands = [],
  chip,
}: {
  placeholder: string;
  onSend: (text: string, attachments: Attachment[]) => void;
  hint?: string;
  /** Shown above the input, inside the floating composer (e.g. "connect your key"). */
  notice?: ReactNode;
  allowImages?: boolean;
  /** Connectors offered when you type "@". */
  mentions?: Mention[];
  /** Views offered when the message starts with "/" (e.g. /trace). */
  commands?: Command[];
  /** A small pill inside the composer, e.g. the agent's project. */
  chip?: ReactNode;
}) {
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [pick, setPick] = useState(0);
  const [dismissed, setDismissed] = useState("");
  const mirror = useRef<HTMLDivElement>(null);
  // "@Sup|" before the caret opens the connector card; the rest of the name shows as ghost text.
  const at = mentions.length ? /(^|\s)@(\w*)$/.exec(text.slice(0, caret)) : null;
  // "/tr" at the start offers the matching commands in the same card.
  const slash = commands.length ? /^\/(\w*)$/.exec(text) : null;
  const query = slash ? slash[1] : (at?.[2] ?? "");
  const matches: (Mention & { command?: Command })[] = slash
    ? commands.filter((c) => c.name.startsWith(query.toLowerCase())).map((c) => ({ name: `/${c.name}`, description: c.description, icon: c.icon, command: c }))
    : at
      ? mentions.filter((m) => m.name.toLowerCase().startsWith(query.toLowerCase()))
      : [];
  const open = matches.length > 0 && dismissed !== text;
  const choice = open ? matches[Math.min(pick, matches.length - 1)] : null;
  const ghost = choice && !slash && caret === text.length ? choice.name.slice(query.length) : "";
  useEffect(() => setPick(0), [query]);
  const runCommand = (c: Command) => {
    c.run();
    setText("");
    setCaret(0);
  };
  const accept = (m: Mention & { command?: Command }) => {
    if (m.command) return runCommand(m.command);
    const before = text.slice(0, caret).replace(/@(\w*)$/, `@${m.name} `);
    const next = before + text.slice(caret).replace(/^\w+/, "");
    setText(next);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(before.length, before.length);
      setCaret(before.length);
    });
  };
  const [pending, setPending] = useState<Pending[]>([]);
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(220, el.scrollHeight)}px`;
  }, [text]);
  useEffect(() => ref.current?.focus(), []);
  const addFiles = (files: Iterable<File>) => {
    for (const file of files) {
      if (!file.type.startsWith("image/")) continue;
      const key = `${Date.now()}-${Math.random()}`;
      const preview = URL.createObjectURL(file);
      setPending((p) => (p.length >= 8 ? p : [...p, { key, preview }]));
      prepareImage(file)
        .then((img) => api.upload(img))
        .then((attachment) => setPending((p) => p.map((x) => (x.key === key ? { ...x, attachment } : x))))
        .catch((err) => {
          toast((err as Error).message, "err");
          setPending((p) => p.filter((x) => x.key !== key));
          URL.revokeObjectURL(preview);
        });
    }
  };
  const remove = (key: string) =>
    setPending((p) => {
      const x = p.find((y) => y.key === key);
      if (x) URL.revokeObjectURL(x.preview);
      return p.filter((y) => y.key !== key);
    });
  const uploading = pending.some((p) => !p.attachment);
  const attachments = pending.flatMap((p) => (p.attachment ? [p.attachment] : []));
  const submit = () => {
    const t = text.trim();
    const exact = commands.find((c) => t === `/${c.name}`);
    if (exact && attachments.length === 0) return runCommand(exact);
    if ((!t && attachments.length === 0) || uploading) return;
    onSend(t, attachments);
    setText("");
    for (const p of pending) URL.revokeObjectURL(p.preview);
    setPending([]);
  };
  const ready = (!!text.trim() || attachments.length > 0) && !uploading;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-3 pb-3 sm:px-6 sm:pb-5">
      <div className="pointer-events-auto mx-auto w-full max-w-[760px]">
        <AnimatePresence>
          {hint && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} className="mb-2 flex justify-center">
              <span className="glass rounded-full px-3 py-1 text-[12px] font-medium text-foreground-2">{hint}</span>
            </motion.div>
          )}
        </AnimatePresence>
        {notice && <div className="mb-2">{notice}</div>}
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ duration: 0.16 }}
              className="glass mb-2 w-full max-w-[400px] overflow-hidden rounded-2xl p-1.5"
              role="listbox"
            >
              {matches.map((m, i) => (
                <button
                  key={m.name}
                  role="option"
                  aria-selected={m === choice}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    accept(m);
                  }}
                  onMouseEnter={() => setPick(i)}
                  className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left ${m === choice ? "bg-secondary" : ""}`}
                >
                  <span className="mt-0.5">{m.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-medium tracking-[-0.015em]">{m.name}</span>
                    <span className="block truncate text-[13px] text-muted-foreground">{m.description}</span>
                  </span>
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
        <div
          className={`glass lens rounded-3xl p-1.5 ${allowImages ? "pl-1.5" : "pl-5"}`}
          onDragOver={allowImages ? (e) => e.preventDefault() : undefined}
          onDrop={
            allowImages
              ? (e) => {
                  e.preventDefault();
                  addFiles(e.dataTransfer.files);
                }
              : undefined
          }
        >
          {pending.length > 0 && (
            <div className="flex flex-wrap gap-2 px-2 pt-1.5 pb-1">
              {pending.map((p) => (
                <div key={p.key} className="relative h-16 w-16 overflow-hidden rounded-xl bg-muted">
                  <img src={p.preview} alt="" className={`h-full w-full object-cover ${p.attachment ? "" : "opacity-50"}`} />
                  {!p.attachment && <span className="absolute inset-0 flex items-center justify-center text-[11px] font-medium">Uploading…</span>}
                  <button type="button" onClick={() => remove(p.key)} aria-label="Remove image" className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-foreground/70 text-background">
                    <X size={12} strokeWidth={2.6} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {chip && <div className="flex px-2 pt-1">{chip}</div>}
          <div className="flex items-end gap-2">
          {allowImages && (
            <>
              <button type="button" className="btn btn-ghost btn-icon h-10 w-10 shrink-0 text-foreground-2" onClick={() => fileInput.current?.click()} aria-label="Attach images">
                <ImagePlus size={19} strokeWidth={2.2} />
              </button>
              <input
                ref={fileInput}
                type="file"
                accept={ACCEPTED_IMAGES.join(",")}
                multiple
                hidden
                onChange={(e) => {
                  addFiles(e.target.files ?? []);
                  e.target.value = "";
                }}
              />
            </>
          )}
          <div className="relative min-w-0 flex-1">
          {mentions.length > 0 && (
            // Mirror under the transparent textarea: colours mentions and shows the ghost completion.
            <div ref={mirror} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden py-2.5 text-[16px] leading-[1.38] tracking-[-0.018em] break-words whitespace-pre-wrap">
              {renderMentions(text, mentions)}
              {ghost && <span className="text-brand opacity-45">{ghost}</span>}
            </div>
          )}
          <textarea
            onScroll={(e) => mirror.current && (mirror.current.scrollTop = e.currentTarget.scrollTop)}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
            onPaste={
              allowImages
                ? (e) => {
                    const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
                    if (files.length) {
                      e.preventDefault();
                      addFiles(files);
                    }
                  }
                : undefined
            }
            ref={ref}
            rows={1}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setCaret(e.target.selectionStart ?? e.target.value.length);
            }}
            onKeyDown={(e) => {
              if (choice && (e.key === "Tab" || e.key === "Enter") && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                accept(choice);
                return;
              }
              if (open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                e.preventDefault();
                setPick((p) => (p + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
                return;
              }
              if (open && e.key === "Escape") {
                e.preventDefault();
                setDismissed(text);
                return;
              }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={placeholder}
            aria-label={placeholder}
            className={`relative block max-h-[220px] w-full resize-none bg-transparent py-2.5 text-[16px] leading-[1.38] tracking-[-0.018em] outline-none placeholder:truncate placeholder:text-tertiary focus-visible:outline-none ${mentions.length ? "text-transparent caret-foreground" : ""}`}
          />
          </div>
          <motion.span animate={{ scale: ready ? 1 : 0.86, opacity: ready ? 1 : 0.4 }} transition={liquidSpring} className="relative shrink-0">
            <LiquidButton elastic={0.35} className="btn-primary btn-icon h-10 w-10" disabled={!ready} onClick={submit} aria-label="Send">
              <ArrowUp size={20} strokeWidth={2.6} />
            </LiquidButton>
          </motion.span>
          </div>
        </div>
      </div>
    </div>
  );
}
