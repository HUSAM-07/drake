import { Copy, Pin, Play, Plus, Trash2, X } from "@/components/icons";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { describeCron, isValidCron, type BotSummary, type MemoryItem, type Routine, type RunRecord } from "@shipwith/core";
import { api } from "../lib/api";
import { actions, toast, useStore } from "../lib/store";
import { Toggle } from "./controls";
import { Avatar, Field, Segmented, timeAgo } from "./ui";

const TABS = ["About", "Memory", "Routines", "Runs"] as const;
type Tab = (typeof TABS)[number];

export function BotPanel({ bot, onClose }: { bot: BotSummary; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("About");
  return (
    <aside className="glass glass-strong flex h-full w-full flex-col overflow-hidden rounded-[var(--radius-2xl)]">
      <div className="relative flex shrink-0 items-center gap-2 px-4 pt-4 pb-3">
        <Avatar emoji={bot.emoji} color={bot.color} size={28} />
        <span className="flex-1 truncate text-[17px] font-semibold tracking-[-0.02em]">{bot.name}</span>
        <button className="btn btn-outline btn-icon h-8 w-8" onClick={onClose} aria-label="Close panel">
          <X size={16} strokeWidth={2.4} />
        </button>
      </div>
      <div className="relative px-4 pb-3">
        <Segmented value={tab} options={TABS} onChange={setTab} />
      </div>
      <div className="relative flex-1 overflow-y-auto px-4 pt-1 pb-5">
        {tab === "About" && <About bot={bot} />}
        {tab === "Memory" && <Memory bot={bot} />}
        {tab === "Routines" && <Routines bot={bot} />}
        {tab === "Runs" && <Runs bot={bot} />}
      </div>
    </aside>
  );
}

function About({ bot }: { bot: BotSummary }) {
  const projects = useStore((s) => s.projects);
  const [form, setForm] = useState({ name: bot.name, emoji: bot.emoji, role: bot.role, model: bot.model ?? "", timezone: bot.timezone, projectId: bot.projectId ?? "", heartbeat: bot.heartbeatMinutes ? String(bot.heartbeatMinutes) : "" });
  const [webhook, setWebhook] = useState("");
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    setForm({ name: bot.name, emoji: bot.emoji, role: bot.role, model: bot.model ?? "", timezone: bot.timezone, projectId: bot.projectId ?? "", heartbeat: bot.heartbeatMinutes ? String(bot.heartbeatMinutes) : "" });
    api.bot(bot.id).then((b) => setWebhook(b.webhookUrl)).catch(() => {});
  }, [bot.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setSaving(true);
    try {
      const b = await api.updateBot(bot.id, { name: form.name, emoji: form.emoji, role: form.role, model: form.model || null, timezone: form.timezone, projectId: form.projectId || null, heartbeatMinutes: form.heartbeat ? Number(form.heartbeat) : null } as any);
      actions.upsertBot(b);
      toast("Saved", "ok");
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (key: "pinned" | "hidden") => {
    const b = await api.updateBot(bot.id, { [key]: !bot[key] });
    actions.upsertBot(b);
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Field label="Emoji">
          <input className="input w-14 text-center text-lg" value={form.emoji} maxLength={4} onChange={(e) => setForm({ ...form, emoji: e.target.value })} />
        </Field>
        <div className="flex-1">
          <Field label="Name">
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
        </div>
      </div>
      <Field label="Job & instructions" hint="What this bot is for. It sees this on every wake.">
        <textarea className="input min-h-36 text-[13px]" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Timezone">
          <input className="input" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} />
        </Field>
        <Field label="Project">
          <select className="input" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
            <option value="">None</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.emoji} {p.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Model (OpenRouter id)" hint="Leave empty for the server default.">
        <input className="input font-mono text-[12.5px]" placeholder="anthropic/claude-sonnet-4.5" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
      </Field>
      <Field label="Heartbeat (minutes)" hint="Off by default. Each heartbeat goes through a cheap gate model first, so a quiet bot costs almost nothing.">
        <input className="input" type="number" min={5} placeholder="off" value={form.heartbeat} onChange={(e) => setForm({ ...form, heartbeat: e.target.value })} />
      </Field>
      <button className="btn btn-primary w-full" onClick={save} disabled={saving}>
        {saving ? "Saving…" : "Save changes"}
      </button>

      <div className="space-y-2 border-t border-border pt-4">
        <span className="label">Webhook (wakes this bot)</span>
        <div className="flex gap-2">
          <input className="input font-mono text-[11px]" readOnly value={webhook} />
          <button className="btn btn-outline h-10 w-10 p-0" onClick={() => navigator.clipboard.writeText(webhook).then(() => toast("Copied"))} aria-label="Copy webhook URL">
            <Copy size={14} />
          </button>
        </div>
        <p className="text-xs text-muted-foreground">POST any payload. A cheap model decides whether it deserves a full turn.</p>
      </div>

      <div className="flex gap-2 border-t border-border pt-4">
        <button className="btn btn-outline flex-1" onClick={() => toggle("pinned")}>
          <Pin size={14} /> {bot.pinned ? "Unpin" : "Pin"}
        </button>
        <button className="btn btn-outline flex-1" onClick={() => toggle("hidden")}>
          {bot.hidden ? "Unhide" : "Hide"}
        </button>
        <button
          className="btn btn-outline text-destructive"
          onClick={async () => {
            if (!confirm(`Delete ${bot.name}? Its conversation, memory and routines are removed.`)) return;
            await api.deleteBot(bot.id);
            actions.removeBot(bot.id);
            navigate("/app");
          }}
          aria-label="Delete bot"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

function Memory({ bot }: { bot: BotSummary }) {
  const [items, setItems] = useState<MemoryItem[] | null>(null);
  const [draft, setDraft] = useState("");
  const [scope, setScope] = useState<"core" | "long">("core");
  const lastMemory = useStore((s) => s.lastMemory);
  const load = () => api.memory(bot.id).then(setItems);
  useEffect(() => {
    load();
  }, [bot.id, lastMemory?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = async () => {
    if (!draft.trim()) return;
    await api.addMemory(bot.id, { scope, content: draft.trim() });
    setDraft("");
    load();
  };
  const grouped = { core: items?.filter((m) => m.scope === "core") ?? [], long: items?.filter((m) => m.scope === "long") ?? [] };
  return (
    <div className="space-y-5">
      <p className="text-[12.5px] text-muted-foreground">Everything the bot remembers, in the open. Core memory is in every prompt; long-term memory is searched when relevant. Shared memory lives under Skills &amp; memory.</p>
      {(["core", "long"] as const).map((s) => (
        <div key={s}>
          <div className="section-label mb-2 pl-1">{s === "core" ? "Core" : "Long-term"} · {grouped[s].length}</div>
          <div className="space-y-1.5">
            {grouped[s].map((m) => (
              <div key={m.id} className="group flex items-start gap-2 squircle rounded-[18px] bg-card shadow-[0_0_0_0.5px_var(--border)] px-3 py-2.5 text-[13px]">
                <span className="flex-1">{m.content}</span>
                <button className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" onClick={async () => { await api.deleteMemory(bot.id, m.id); load(); }} aria-label="Forget">
                  <Trash2 size={13} className="text-muted-foreground hover:text-destructive" />
                </button>
              </div>
            ))}
            {items && grouped[s].length === 0 && <div className="text-[12.5px] text-muted-foreground">Nothing yet.</div>}
          </div>
        </div>
      ))}
      <div className="space-y-2 border-t border-border pt-4">
        <textarea className="input min-h-20 text-[13px]" placeholder="Teach it something…" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <div className="flex gap-2">
          <select className="input w-auto" value={scope} onChange={(e) => setScope(e.target.value as "core" | "long")}>
            <option value="core">Core</option>
            <option value="long">Long-term</option>
          </select>
          <button className="btn btn-primary flex-1" onClick={add}>
            <Plus size={14} /> Remember
          </button>
        </div>
      </div>
    </div>
  );
}

const PRESETS = [
  { label: "Weekdays 9am", cron: "0 9 * * 1-5" },
  { label: "Daily 8am", cron: "0 8 * * *" },
  { label: "Hourly", cron: "0 * * * *" },
  { label: "Mondays 10am", cron: "0 10 * * 1" },
];

function Routines({ bot }: { bot: BotSummary }) {
  const [list, setList] = useState<Routine[] | null>(null);
  const [form, setForm] = useState({ name: "", cron: "0 9 * * 1-5", prompt: "" });
  const [adding, setAdding] = useState(false);
  const runs = useStore((s) => s.runs[bot.id]);
  const load = () => api.routines(bot.id).then(setList);
  useEffect(() => {
    load();
  }, [bot.id, runs?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const valid = isValidCron(form.cron);
  const add = async () => {
    if (!form.name.trim() || !valid) return;
    await api.addRoutine(bot.id, { ...form, tz: bot.timezone });
    setForm({ name: "", cron: "0 9 * * 1-5", prompt: "" });
    setAdding(false);
    load();
  };
  return (
    <div className="space-y-3">
      <p className="text-[12.5px] text-muted-foreground">Routines wake {bot.name} on a schedule, even when you're offline. Bots can also schedule their own.</p>
      {list?.map((r) => (
        <div key={r.id} className="squircle rounded-[18px] bg-card shadow-[0_0_0_0.5px_var(--border)] p-3">
          <div className="flex items-center gap-2">
            <span className="flex-1 truncate text-[13.5px] font-medium">{r.name}</span>
            <Toggle checked={r.enabled} onChange={async () => { await api.updateRoutine(bot.id, r.id, { enabled: !r.enabled }); load(); }} ariaLabel={`${r.name} enabled`} />
          </div>
          <div className="mt-1 text-[12px] text-muted-foreground">
            {describeCron(r.cron)} · {r.tz}
            {r.enabled && r.nextRunAt ? ` · next ${new Date(r.nextRunAt).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}` : ""}
          </div>
          {r.prompt && <p className="mt-2 line-clamp-3 text-[12.5px] text-foreground-2">{r.prompt}</p>}
          <div className="mt-2 flex gap-1">
            <button className="btn btn-ghost h-7 px-2 text-[12px]" onClick={async () => { await api.runRoutine(bot.id, r.id); toast(`Running ${r.name}`); }}>
              <Play size={12} /> Run now
            </button>
            <button className="btn btn-ghost h-7 px-2 text-[12px]" onClick={async () => { await api.deleteRoutine(bot.id, r.id); load(); }}>
              <Trash2 size={12} /> Delete
            </button>
          </div>
        </div>
      ))}
      {list?.length === 0 && !adding && <div className="rounded-[18px] border border-dashed border-strong p-4 text-center text-[12.5px] text-muted-foreground">No routines yet.</div>}
      {adding ? (
        <div className="space-y-3 squircle rounded-[18px] bg-card shadow-[0_0_0_0.5px_var(--border)] p-3">
          <Field label="Name">
            <input className="input" placeholder="Morning briefing" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Schedule" hint={valid ? `${describeCron(form.cron)} (${bot.timezone})` : "min hour day month weekday"}>
            <input className={`input font-mono text-[12.5px] ${valid ? "" : "border-destructive"}`} value={form.cron} onChange={(e) => setForm({ ...form, cron: e.target.value })} />
          </Field>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button key={p.cron} className="chip hover:border-strong" onClick={() => setForm({ ...form, cron: p.cron })}>
                {p.label}
              </button>
            ))}
          </div>
          <Field label="What should it do?">
            <textarea className="input min-h-20 text-[13px]" placeholder="Check my calendar and inbox, then send me a 5-bullet briefing." value={form.prompt} onChange={(e) => setForm({ ...form, prompt: e.target.value })} />
          </Field>
          <div className="flex gap-2">
            <button className="btn btn-ghost flex-1" onClick={() => setAdding(false)}>Cancel</button>
            <button className="btn btn-primary flex-1" disabled={!form.name.trim() || !valid} onClick={add}>Add routine</button>
          </div>
        </div>
      ) : (
        <button className="btn btn-outline w-full" onClick={() => setAdding(true)}>
          <Plus size={14} /> New routine
        </button>
      )}
    </div>
  );
}

const RUN_TONE: Record<string, string> = { completed: "var(--success)", skipped: "var(--muted-foreground)", failed: "var(--destructive)", cancelled: "var(--muted-foreground)", running: "var(--primary)", queued: "var(--primary)", waiting_approval: "var(--warning)" };

function Runs({ bot }: { bot: BotSummary }) {
  const [runs, setRuns] = useState<RunRecord[] | null>(null);
  const live = useStore((s) => s.runs[bot.id]);
  useEffect(() => {
    api.runs(bot.id).then(setRuns);
  }, [bot.id, live?.status]);
  const total = (runs ?? []).reduce((n, r) => n + (r.usage?.cost ?? 0), 0);
  return (
    <div className="space-y-2">
      <p className="text-[12.5px] text-muted-foreground">
        Every wake is a durable run on <span className="font-medium text-foreground-2">{runs?.[0]?.engine ?? "the run engine"}</span>. Recent spend: ${total.toFixed(4)}.
      </p>
      {runs?.map((r) => (
        <Link
          key={r.id}
          to={`/app/bot/${bot.id}/run/${r.id}`}
          className="squircle group block rounded-[18px] bg-card p-3 text-[12.5px] shadow-[0_0_0_0.5px_var(--border)] transition-shadow hover:shadow-[0_0_0_1px_var(--border-strong)]"
        >
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full" style={{ background: RUN_TONE[r.status] }} />
            <span className="font-medium capitalize">{r.status.replace("_", " ")}</span>
            <span className="text-muted-foreground">· {r.primaryKind.replace("_", " ")}</span>
            <span className="ml-auto text-muted-foreground">{timeAgo(r.startedAt)}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
            <span>{r.steps} steps</span>
            <span>{(r.usage.promptTokens / 1000).toFixed(1)}k in · {r.usage.cachedTokens ? `${Math.round((r.usage.cachedTokens / Math.max(1, r.usage.promptTokens)) * 100)}% cached` : "no cache"}</span>
            <span>${r.usage.cost.toFixed(4)}</span>
            {r.loadedTools.length > 0 && <span>+{r.loadedTools.join(", ")}</span>}
          </div>
          {r.error && <div className="mt-1.5 text-destructive">{r.error}</div>}
          <div className="mt-1.5 text-[12px] text-muted-foreground transition-colors group-hover:text-foreground">View trace →</div>
        </Link>
      ))}
      {runs?.length === 0 && <div className="text-[12.5px] text-muted-foreground">No runs yet.</div>}
    </div>
  );
}
