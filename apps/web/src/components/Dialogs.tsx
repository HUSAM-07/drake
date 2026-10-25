import { Blocks, Check, Cpu, Hash, Inbox, Plus, Search, Settings, Sparkles } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BOT_EMOJIS } from "@shipwith/core";
import { api } from "../lib/api";
import { actions, toast, useStore } from "../lib/store";
import { materialize, morphSpring } from "../lib/motion";
import { Modal } from "./controls";
import { Avatar, Field } from "./ui";

const TEMPLATES = [
  { name: "Researcher", emoji: "🦉", color: "#af52de", role: "Deep research specialist. Investigate questions thoroughly using the web and your computer, cite sources, and deliver crisp written briefs. Delegate parallel threads to sub-agents." },
  { name: "Inbox Triage", emoji: "🐝", color: "#ffcc00", role: "Watch incoming events and webhooks. Ignore noise. When something needs the human, send one short message with the decision they need to make." },
  { name: "Engineer", emoji: "🦖", color: "#34c759", role: "Software engineer with a Linux computer. Clone repos, write and run code, run tests, and report what changed. Ask before pushing or deploying." },
  { name: "Chief of Staff", emoji: "🦊", color: "#ff9500", role: "Keep the human organised: daily briefings, follow-ups on open loops, reminders, and coordination with the other bots on the team." },
];

export function NewBotDialog({ open, onClose, projectId = null }: { open: boolean; onClose: () => void; projectId?: string | null }) {
  const projects = useStore((s) => s.projects);
  const [form, setForm] = useState({ name: "", role: "", emoji: "", projectId: "" });
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    if (open) setForm({ name: "", role: "", emoji: "", projectId: projectId ?? "" });
  }, [open, projectId]);
  const create = async () => {
    if (!form.name.trim()) return;
    setBusy(true);
    try {
      const bot = await api.createBot({ name: form.name.trim(), role: form.role, emoji: form.emoji || undefined, projectId: form.projectId || null });
      actions.upsertBot(bot);
      onClose();
      // Adding an agent from a project's board keeps you on the board.
      if (!projectId) navigate(`/app/bot/${bot.id}`);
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
                onClick={() => setForm({ ...form, name: t.name, role: t.role, emoji: t.emoji })}
                className={`squircle flex items-center gap-3 rounded-[18px] px-3 py-3 text-left text-[15px] transition-all duration-300 ${form.name === t.name ? "bg-secondary shadow-[0_0_0_2px_var(--foreground)]" : "bg-muted shadow-[inset_0_0_0_1px_var(--border)] hover:bg-secondary"}`}
              >
                <Avatar emoji={t.emoji} color={t.color} size={34} />
                <span className="font-semibold tracking-[-0.015em]">{t.name}</span>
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
        {projects.length > 0 && (
          <Field label="Project" hint="Agents in a project take tasks from its Delegate board.">
            <select className="input" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
              <option value="">No project (account-wide)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.emoji} {p.name}
                </option>
              ))}
            </select>
          </Field>
        )}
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
                <button key={b.id} onClick={() => setPicked(on ? picked.filter((x) => x !== b.id) : picked.length < 6 ? [...picked, b.id] : picked)} className={`flex w-full items-center gap-3 rounded-[16px] px-3 py-2.5 text-left text-[15px] transition-colors ${on ? "bg-secondary" : "hover:bg-muted"}`}>
                  <Avatar emoji={b.emoji} color={b.color} size={24} />
                  <span className="flex-1">{b.name}</span>
                  <span className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 transition-colors ${on ? "border-[var(--foreground)] bg-primary text-primary-foreground" : "border-strong"}`}>{on && <Check size={13} strokeWidth={3.2} />}</span>
                </button>
              );
            })}
          </div>
          {bots.length < 2 && <p className="mt-2 text-xs text-muted-foreground">Create at least two bots first.</p>}
        </div>
        <p className="text-xs text-muted-foreground">Your messages wake every member. Bots wake each other only when they @mention one another.</p>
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
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[16vh]"
          onMouseDown={onClose}
        >
          <motion.div
            {...materialize}
            className="w-full max-w-[640px] origin-top"
            onMouseDown={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Search"
          >
            <div className="glass glass-strong lens flex items-center gap-3 rounded-full px-5">
              <Search size={22} strokeWidth={2.2} className="relative text-muted-foreground" />
              <input
                autoFocus
                className="relative h-[60px] flex-1 bg-transparent text-[22px] font-normal tracking-[-0.02em] outline-none placeholder:text-tertiary focus-visible:outline-none"
                placeholder="shipwith Search"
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
            </div>
            <motion.div initial={{ opacity: 0, y: -12, scaleY: 0.92 }} animate={{ opacity: 1, y: 0, scaleY: 1 }} transition={{ ...morphSpring, delay: 0.04 }} className="glass glass-strong mt-2.5 max-h-[50vh] origin-top overflow-y-auto rounded-[var(--radius-2xl)] p-2">
              {items.map((it, k) => (
                <button key={it.id} onMouseEnter={() => setI(k)} onClick={() => run(k)} className={`relative isolate flex w-full items-center gap-3 rounded-[16px] px-3 py-2.5 text-left text-[15px] transition-colors duration-150 ${k === i ? "text-primary-foreground" : ""}`}>
                  {k === i && <motion.span layoutId="palette-selection" transition={morphSpring} className="absolute inset-0 -z-[1] rounded-[16px] bg-primary shadow-[inset_0_1px_0_rgb(255_255_255/0.4)]" />}
                  <span className={`flex w-7 justify-center ${k === i ? "" : "text-muted-foreground"}`}>{it.icon}</span>
                  <span className="flex-1 font-medium tracking-[-0.015em]">{it.label}</span>
                  <span className={`text-[13px] ${k === i ? "opacity-60" : "text-muted-foreground"}`}>{it.sub}</span>
                </button>
              ))}
              {items.length === 0 && <div className="relative px-3 py-8 text-center text-[15px] text-muted-foreground">No results</div>}
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
