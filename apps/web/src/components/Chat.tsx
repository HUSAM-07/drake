import { ArrowUp, Bell, Bot as BotIcon, Check, ChevronRight, Clock, PanelRight, Send, Square, Webhook, Wrench, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Approval, BotSummary, ToolCall } from "@drake/core";
import type { Entry } from "../lib/api";
import { api } from "../lib/api";
import { actions, useStore } from "../lib/store";
import { Avatar, clock, Markdown, statusColor, statusLabel, Thinking } from "./ui";

// ---------------------------------------------------------------- helpers

function args(c: ToolCall): Record<string, any> {
  try {
    return JSON.parse(c.function.arguments || "{}");
  } catch {
    return {};
  }
}

const TOOL_LABEL: Record<string, string> = {
  shell: "Ran a command",
  read_file: "Read a file",
  write_file: "Wrote a file",
  list_files: "Listed files",
  web_fetch: "Read a web page",
  browser: "Used the browser",
  http_request: "Called an API",
  memory_search: "Searched memory",
  memory_write: "Saved to memory",
  tool_search: "Found tools",
  spawn_subagent: "Delegated to a sub-agent",
  send_to_bot: "Messaged a teammate",
  create_routine: "Scheduled a routine",
  list_routines: "Checked routines",
  delete_routine: "Removed a routine",
  save_skill: "Saved a skill",
  load_skill: "Loaded a skill",
};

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

const WAKE_ICON: Record<string, ReactNode> = {
  routine: <Clock size={13} />,
  webhook: <Webhook size={13} />,
  bot_message: <BotIcon size={13} />,
  heartbeat: <Bell size={13} />,
};

const SURFACE_LABEL: Record<string, string> = { telegram: "Telegram", slack: "Slack", cli: "Terminal", api: "API" };

// ---------------------------------------------------------------- pieces

function ToolChip({ call, result, approval }: { call: ToolCall; result?: Entry; approval?: Approval }) {
  const [open, setOpen] = useState(false);
  const pending = !result && !approval;
  return (
    <div className="rise">
      <button onClick={() => setOpen((v) => !v)} className="group flex max-w-full items-center gap-2 rounded-lg py-1 pr-2 text-left text-[12.5px] text-muted hover:text-text-2">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2">
          {pending ? <span className="spin block h-2.5 w-2.5 rounded-full border border-muted border-t-transparent" /> : <Wrench size={11} />}
        </span>
        <span className="shrink-0 font-medium text-text-2">{TOOL_LABEL[call.function.name] ?? call.function.name}</span>
        <span className="truncate font-mono text-[11.5px]">{toolSummary(call)}</span>
        <ChevronRight size={13} className={`shrink-0 transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="mt-1 mb-2 ml-7 space-y-2">
          <pre className="max-h-48 overflow-auto rounded-lg border border-line bg-bg-2 p-2.5 font-mono text-[11.5px] whitespace-pre-wrap text-text-2">{JSON.stringify(args(call), null, 2)}</pre>
          {result && <pre className="max-h-64 overflow-auto rounded-lg border border-line bg-bg-2 p-2.5 font-mono text-[11.5px] whitespace-pre-wrap text-muted">{result.text}</pre>}
        </div>
      )}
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
  return (
    <div className="rise overflow-hidden rounded-2xl border" style={{ borderColor: "color-mix(in oklab, var(--warn) 35%, var(--line))", background: "color-mix(in oklab, var(--warn) 5%, var(--surface))" }}>
      <div className="flex items-start gap-3 p-4">
        {!compact && bot && <Avatar emoji={bot.emoji} color={bot.color} size={30} />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 text-[13.5px]">
            <span className="font-semibold">{compact ? "Approval needed" : `${bot?.name ?? "A bot"} wants to ${TOOL_LABEL[approval.tool]?.toLowerCase().replace(/^ran/, "run").replace(/^wrote/, "write").replace(/^used/, "use").replace(/^called/, "call") ?? `use ${approval.tool}`}`}</span>
            <span className="chip font-mono">{approval.tool}</span>
            {approval.unattended && <span className="text-[11.5px] text-muted">expires in {Math.ceil(remaining / 60000)}m</span>}
          </div>
          <pre className="mt-2 max-h-40 overflow-auto rounded-lg border border-line bg-bg-2 p-2.5 font-mono text-[11.5px] whitespace-pre-wrap text-text-2">
            {approval.tool === "shell" ? String(approval.args.command) : JSON.stringify(approval.args, null, 2)}
          </pre>
          <p className="mt-2 text-[12.5px] text-muted">
            <span className="font-medium text-text-2">Auto Review:</span> {approval.reason}
          </p>
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-4 py-2.5">
        <button className="btn btn-ghost h-8" disabled={!!busy} onClick={() => decide("reject")}>
          <X size={14} /> Reject
        </button>
        <button className="btn btn-primary h-8" disabled={!!busy} onClick={() => decide("approve")}>
          <Check size={14} /> {busy === "approve" ? "Approving…" : "Approve"}
        </button>
      </div>
    </div>
  );
}

function BotHeader({ bot, onTogglePanel, panelOpen }: { bot: BotSummary; onTogglePanel: () => void; panelOpen: boolean }) {
  const run = useStore((s) => s.runs[bot.id]);
  const active = run && ["queued", "running", "waiting_approval"].includes(run.status);
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-4 pl-14 md:pl-5">
      <Avatar emoji={bot.emoji} color={bot.color} size={30} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h1 className="truncate text-[15px] font-semibold tracking-tight">{bot.name}</h1>
          <span className="hidden text-[12px] text-muted sm:inline">@{bot.handle}</span>
        </div>
        <div className="flex items-center gap-1.5 text-[11.5px] text-muted">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: statusColor(bot.status) }} />
          {statusLabel(bot.status)}
          {run?.usage?.cost ? <span className="hidden sm:inline">· last run ${run.usage.cost.toFixed(4)}</span> : null}
        </div>
      </div>
      {active && (
        <button className="btn btn-ghost h-8 text-[12.5px]" onClick={() => api.cancelRun(bot.id, run.id)} title="Stop the current run">
          <Square size={12} /> Stop
        </button>
      )}
      <button className={`btn h-8 w-8 p-0 ${panelOpen ? "btn-outline" : "btn-ghost"}`} onClick={onTogglePanel} aria-label="Bot details" title="Bot details">
        <PanelRight size={16} />
      </button>
    </header>
  );
}

// ---------------------------------------------------------------- feed

type Row =
  | { kind: "user"; entry: Entry }
  | { kind: "wake"; entry: Entry }
  | { kind: "assistant"; entry: Entry; bot: BotSummary }
  | { kind: "send"; entry: Entry; text: string; bot: BotSummary }
  | { kind: "tools"; calls: { call: ToolCall; result?: Entry; approval?: Approval }[] }
  | { kind: "note"; entry: Entry };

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
      const calls = (e.toolCalls ?? []).filter((c) => c.function.name !== "send_to_user");
      if (calls.length) {
        const last = rows[rows.length - 1];
        const items = calls.map((c) => ({ call: c, result: results.get(c.id), approval: approvals.find((a) => a.toolCallId === c.id) }));
        if (last?.kind === "tools") last.calls.push(...items);
        else rows.push({ kind: "tools", calls: items });
      }
      for (const c of e.toolCalls ?? []) if (c.function.name === "send_to_user") rows.push({ kind: "send", entry: e, text: String(args(c).text ?? ""), bot });
    } else if (e.kind === "system_note") rows.push({ kind: "note", entry: e });
  }
  return rows;
}

function RowView({ row }: { row: Row }) {
  switch (row.kind) {
    case "user":
      return (
        <div className="rise flex justify-end">
          <div className="max-w-[min(85%,640px)]">
            <div className="rounded-[18px] rounded-br-md bg-surface-3 px-4 py-2.5 text-[14.5px] leading-relaxed whitespace-pre-wrap">{row.entry.text}</div>
            <div className="mt-1 pr-1 text-right text-[10.5px] text-muted">
              {row.entry.surface && SURFACE_LABEL[row.entry.surface] ? `via ${SURFACE_LABEL[row.entry.surface]} · ` : ""}
              {clock(row.entry.createdAt)}
            </div>
          </div>
        </div>
      );
    case "wake":
      return (
        <div className="rise flex items-center gap-2 text-[12px] text-muted">
          <span className="flex h-5 w-5 items-center justify-center rounded-md border border-line bg-surface-2">{WAKE_ICON[row.entry.wake!.kind] ?? <Bell size={12} />}</span>
          <span className="font-medium text-text-2">
            {row.entry.wake!.kind === "routine" ? "Routine fired" : row.entry.wake!.kind === "webhook" ? "Webhook received" : row.entry.wake!.kind === "bot_message" ? `Message from @${row.entry.author}` : "Heartbeat"}
          </span>
          <span className="truncate">{row.entry.text.replace(/^Routine "[^"]+" fired\.\s*/, "").split("\n")[0]}</span>
          <span className="ml-auto shrink-0">{clock(row.entry.createdAt)}</span>
        </div>
      );
    case "assistant":
    case "send":
      return (
        <div className="rise flex gap-3">
          <Avatar emoji={row.bot.emoji} color={row.bot.color} size={28} />
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="mb-1 flex items-center gap-2 text-[12px]">
              <span className="font-semibold text-text">{row.bot.name}</span>
              {row.kind === "send" && (
                <span className="chip h-5 gap-1 border-transparent text-[10.5px]" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
                  <Send size={10} /> sent to you
                </span>
              )}
              <span className="text-muted">{clock(row.entry.createdAt)}</span>
            </div>
            <Markdown text={row.kind === "send" ? row.text : row.entry.text} className={row.kind === "assistant" && !row.entry.visible ? "text-text-2 opacity-70" : ""} />
          </div>
        </div>
      );
    case "tools":
      return (
        <div className="space-y-0.5 pl-10">
          {row.calls.map((c) => (
            <div key={c.call.id}>
              <ToolChip call={c.call} result={c.result} approval={c.approval} />
              {c.approval && <div className="my-2"><ApprovalCard approval={c.approval} compact /></div>}
            </div>
          ))}
        </div>
      );
    case "note":
      return <div className="rise mx-auto max-w-md rounded-xl border border-line bg-surface-2 px-3 py-2 text-center text-[12.5px] text-muted">{row.entry.text}</div>;
  }
}

const SUGGESTIONS = ["What can you do for me?", "Every weekday at 9am, send me a short briefing", "Research the best note-taking apps and summarise", "Remember that I prefer concise answers"];

export function ChatView({ bot, panelOpen, onTogglePanel }: { bot: BotSummary; panelOpen: boolean; onTogglePanel: () => void }) {
  const entries = useStore((s) => s.messages[bot.id]);
  const approvals = useStore((s) => s.approvals);
  const activity = useStore((s) => s.activity[bot.id]);
  const scroller = useRef<HTMLDivElement>(null);
  const [stick, setStick] = useState(true);

  useEffect(() => {
    if (!entries) actions.loadMessages(bot.id).catch(() => {});
  }, [bot.id, entries]);
  useEffect(() => {
    actions.markRead(bot.id);
  }, [bot.id, entries?.length]);

  const rows = useMemo(() => buildRows(entries ?? [], bot, approvals), [entries, bot, approvals]);
  const orphanApprovals = approvals.filter((a) => a.botId === bot.id && !(entries ?? []).some((e) => e.toolCalls?.some((c) => c.id === a.toolCallId)));

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick) el.scrollTop = el.scrollHeight;
  }, [rows.length, activity, stick, entries]);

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
  const stepLabel = activity?.step === "tool" ? `Using ${activity.detail}` : activity?.step === "reviewing" ? `Auto Review is checking ${activity.detail}` : activity?.step === "subagent" ? "Sub-agent working" : activity?.step === "compacted" ? "Compacting context" : "Thinking";

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <BotHeader bot={bot} onTogglePanel={onTogglePanel} panelOpen={panelOpen} />
      <div ref={scroller} onScroll={onScroll} className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[760px] space-y-5 px-4 py-6 sm:px-6">
          {entries && rows.length === 0 && (
            <div className="flex flex-col items-center pt-[10vh] text-center">
              <Avatar emoji={bot.emoji} color={bot.color} size={64} />
              <h2 className="mt-5 text-2xl font-semibold tracking-tight">{bot.name}</h2>
              <p className="mt-2 max-w-md text-sm whitespace-pre-line text-muted">{bot.role.split("\n")[0] || "Your always-on teammate. Give it a job and it keeps working after you close the tab."}</p>
              <div className="mt-8 grid w-full max-w-lg gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => actions.send(bot.id, s)} className="rounded-xl border border-line bg-surface px-3.5 py-3 text-left text-[13px] text-text-2 transition-colors hover:border-line-2 hover:text-text">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!entries && <div className="pt-20 text-center"><Thinking label="Loading" /></div>}
          {rows.map((r, i) => (
            <RowView key={i} row={r} />
          ))}
          {orphanApprovals.map((a) => (
            <ApprovalCard key={a.id} approval={a} />
          ))}
          {working && (
            <div className="flex items-center gap-3 pl-0.5">
              <Avatar emoji={bot.emoji} color={bot.color} size={28} />
              <Thinking label={stepLabel} />
            </div>
          )}
        </div>
      </div>
      <Composer key={bot.id} placeholder={`Message ${bot.name}`} onSend={(t) => actions.send(bot.id, t)} hint={working ? "It's working — new messages are folded into the current run." : undefined} />
    </div>
  );
}

export function Composer({ placeholder, onSend, hint }: { placeholder: string; onSend: (text: string) => void; hint?: string }) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(220, el.scrollHeight)}px`;
  }, [text]);
  useEffect(() => ref.current?.focus(), []);
  const submit = () => {
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText("");
  };
  return (
    <div className="shrink-0 px-3 pb-3 sm:px-6 sm:pb-5">
      <div className="mx-auto w-full max-w-[760px]">
        <div className="panel flex items-end gap-2 rounded-[20px] p-2 pl-4 focus-within:border-line-2">
          <textarea
            ref={ref}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={placeholder}
            aria-label={placeholder}
            className="max-h-[220px] flex-1 resize-none bg-transparent py-2 text-[14.5px] leading-relaxed outline-none placeholder:text-muted focus-visible:outline-none"
          />
          <button className="btn btn-primary h-9 w-9 shrink-0 rounded-full p-0 disabled:opacity-30" disabled={!text.trim()} onClick={submit} aria-label="Send">
            <ArrowUp size={17} />
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between px-2 text-[11px] text-muted">
          <span>{hint ?? "Enter to send · Shift+Enter for a new line"}</span>
        </div>
      </div>
    </div>
  );
}
