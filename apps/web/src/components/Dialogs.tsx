import { Blocks, Cpu, Hash, Inbox, Plus, Search, Settings, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BOT_EMOJIS } from "@drake/core";
import { api } from "../lib/api";
import { actions, toast, useStore } from "../lib/store";
import { Avatar, Field, Modal } from "./ui";

const TEMPLATES = [
  { name: "Researcher", emoji: "🦉", role: "Deep research specialist. Investigate questions thoroughly using the web and your computer, cite sources, and deliver crisp written briefs. Delegate parallel threads to sub-agents." },
  { name: "Inbox Triage", emoji: "🐝", role: "Watch incoming events and webhooks. Ignore noise. When something needs the human, send one short message with the decision they need to make." },
  { name: "Engineer", emoji: "🦖", role: "Software engineer with a Linux computer. Clone repos, write and run code, run tests, and report what changed. Ask before pushing or deploying." },
  { name: "Chief of Staff", emoji: "🦊", role: "Keep the human organised: daily briefings, follow-ups on open loops, reminders, and coordination with the other bots on the team." },
];

export function NewBotDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = useState({ name: "", role: "", emoji: "" });
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    if (open) setForm({ name: "", role: "", emoji: "" });
  }, [open]);
  const create = async () => {
    if (!form.name.trim()) return;
    setBusy(true);
    try {
      const bot = await api.createBot({ name: form.name.trim(), role: form.role, emoji: form.emoji || undefined });
      actions.upsertBot(bot);
      onClose();
      navigate(`/app/bot/${bot.id}`);
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="New bot" width={560}>
      <div className="space-y-4">
        <div>
          <span className="label">Start from a template</span>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {TEMPLATES.map((t) => (
              <button
                key={t.name}
                onClick={() => setForm({ name: t.name, role: t.role, emoji: t.emoji })}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[13px] transition-colors ${form.name === t.name ? "border-line-2 bg-surface-3" : "border-line hover:border-line-2"}`}
              >
                <span className="text-lg">{t.emoji}</span>
                <span className="font-medium">{t.name}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-end gap-2">
          <Field label="Emoji">
            <select className="input w-16 px-2 text-lg" value={form.emoji} onChange={(e) => setForm({ ...form, emoji: e.target.value })}>
              <option value="">✨</option>
              {BOT_EMOJIS.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
          </Field>
          <div className="flex-1">
            <Field label="Name">
              <input className="input" placeholder="e.g. Scout" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && create()} />
            </Field>
          </div>
        </div>
        <Field label="Its job" hint="Bots are named teammates with a job. They share your account's computer but keep their own chat and memory.">
          <textarea className="input min-h-28 text-[13px]" placeholder="What should this bot own?" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} />
        </Field>
        <div className="flex justify-end gap-2">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!form.name.trim() || busy} onClick={create}>
            {busy ? "Creating…" : "Create bot"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function NewGroupDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const bots = useStore((s) => Object.values(s.bots));
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const navigate = useNavigate();
  useEffect(() => {
    if (open) {
      setName("");
      setPicked([]);
    }
  }, [open]);
  const create = async () => {
    try {
      const g = await api.createGroup({ name, botIds: picked });
      actions.setGroups(await api.groups());
      onClose();
      navigate(`/app/group/${g.id}`);
    } catch (err) {
      toast((err as Error).message, "err");
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="New group">
      <div className="space-y-4">
        <Field label="Name">
          <input className="input" placeholder="War room" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div>
          <span className="label">Members (2–6)</span>
          <div className="mt-2 space-y-1">
            {bots.map((b) => {
              const on = picked.includes(b.id);
              return (
                <button key={b.id} onClick={() => setPicked(on ? picked.filter((x) => x !== b.id) : picked.length < 6 ? [...picked, b.id] : picked)} className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-[13.5px] ${on ? "border-line-2 bg-surface-3" : "border-line hover:border-line-2"}`}>
                  <Avatar emoji={b.emoji} color={b.color} size={24} />
                  <span className="flex-1">{b.name}</span>
                  <span className={`h-4 w-4 rounded-full border ${on ? "border-accent bg-accent" : "border-line-2"}`} />
                </button>
              );
            })}
          </div>
          {bots.length < 2 && <p className="mt-2 text-xs text-muted">Create at least two bots first.</p>}
        </div>
        <p className="text-xs text-muted">Your messages wake every member. Bots wake each other only when they @mention one another.</p>
        <div className="flex justify-end gap-2">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!name.trim() || picked.length < 2} onClick={create}>Create group</button>
        </div>
      </div>
    </Modal>
  );
}

export function CommandPalette({ open, onClose, onNewBot }: { open: boolean; onClose: () => void; onNewBot: () => void }) {
  const bots = useStore((s) => s.bots);
  const groups = useStore((s) => s.groups);
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const navigate = useNavigate();
  useEffect(() => {
    if (open) {
      setQ("");
      setI(0);
    }
  }, [open]);
  const items = useMemo(() => {
    const all = [
      ...Object.values(bots).map((b) => ({ id: b.id, label: b.name, sub: `@${b.handle}`, icon: <Avatar emoji={b.emoji} color={b.color} size={22} />, go: () => navigate(`/app/bot/${b.id}`) })),
      ...groups.map((g) => ({ id: g.id, label: g.name, sub: "group", icon: <Hash size={16} />, go: () => navigate(`/app/group/${g.id}`) })),
      { id: "new", label: "New bot", sub: "create", icon: <Plus size={16} />, go: onNewBot },
      { id: "inbox", label: "Inbox", sub: "approvals", icon: <Inbox size={16} />, go: () => navigate("/app/inbox") },
      { id: "computer", label: "Computer", sub: "files", icon: <Cpu size={16} />, go: () => navigate("/app/computer") },
      { id: "skills", label: "Skills & memory", sub: "", icon: <Sparkles size={16} />, go: () => navigate("/app/skills") },
      { id: "connect", label: "Connect apps", sub: "Telegram, Slack", icon: <Blocks size={16} />, go: () => navigate("/app/connect") },
      { id: "settings", label: "Settings", sub: "", icon: <Settings size={16} />, go: () => navigate("/app/settings") },
    ];
    const needle = q.toLowerCase();
    return all.filter((x) => !needle || `${x.label} ${x.sub}`.toLowerCase().includes(needle));
  }, [bots, groups, q, navigate, onNewBot]);
  const run = (k: number) => {
    const it = items[k];
    if (!it) return;
    onClose();
    it.go();
  };
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[14vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div className="panel rise w-full max-w-lg overflow-hidden" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search size={16} className="text-muted" />
          <input
            autoFocus
            className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted focus-visible:outline-none"
            placeholder="Jump to a bot, group or page…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setI(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") setI((v) => Math.min(items.length - 1, v + 1));
              else if (e.key === "ArrowUp") setI((v) => Math.max(0, v - 1));
              else if (e.key === "Enter") run(i);
              else if (e.key === "Escape") onClose();
            }}
          />
          <span className="kbd">esc</span>
        </div>
        <div className="max-h-80 overflow-y-auto p-1.5">
          {items.map((it, k) => (
            <button key={it.id} onMouseEnter={() => setI(k)} onClick={() => run(k)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[13.5px] ${k === i ? "bg-surface-3" : ""}`}>
              <span className="flex w-6 justify-center text-muted">{it.icon}</span>
              <span className="flex-1">{it.label}</span>
              <span className="text-[12px] text-muted">{it.sub}</span>
            </button>
          ))}
          {items.length === 0 && <div className="px-3 py-6 text-center text-sm text-muted">No matches</div>}
        </div>
      </div>
    </div>
  );
}
