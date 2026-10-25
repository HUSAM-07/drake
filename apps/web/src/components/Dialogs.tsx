import { Bell, Check, Cpu, Hash, Plus, Search, Settings, Sparkles, Storefront, Users } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { TEAMMATES, type Teammate } from "../lib/teammates";
import { CharacterAvatar } from "./avatar/CharacterAvatar";
import { api } from "../lib/api";
import { actions, toast, useStore } from "../lib/store";
import { materialize, morphSpring } from "../lib/motion";
import { Modal } from "./controls";
import { Avatar, Field } from "./ui";


export function NewBotDialog({ open, onClose, projectId = null }: { open: boolean; onClose: () => void; projectId?: string | null }) {
  const projects = useStore((s) => s.projects);
  const [form, setForm] = useState({ name: "", role: "", template: null as Teammate | null, projectId: "" });
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    if (open) setForm({ name: "", role: "", template: null, projectId: projectId ?? "" });
  }, [open, projectId]);
  const create = async () => {
    if (!form.name.trim()) return;
    setBusy(true);
    try {
      const t = form.template;
      const bot = await api.createBot({ name: form.name.trim(), role: form.role, projectId: form.projectId || null, ...(t ? { label: t.label, color: t.color, avatar: { shape: t.shape, face: t.face } } : {}) });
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
    <Modal open={open} onClose={onClose} title="New agent" width={560}>
      <div className="space-y-4">
        <div>
          <span className="label">Start from a template</span>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {TEAMMATES.slice(0, 6).map((t) => (
              <button
                key={t.name}
                onClick={() => setForm({ ...form, name: t.name, role: t.role, template: t })}
                className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors ${form.template === t ? "bg-secondary ring-2 ring-foreground" : "bg-muted hover:bg-secondary"}`}
              >
                <CharacterAvatar shape={t.shape} face={t.face} color={t.color} size={32} />
                <span className="min-w-0">
                  <span className="block truncate text-[14.5px] font-medium">{t.name}</span>
                  <span className="block truncate text-[12px] text-muted-foreground">{t.label}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
        <Field label="Name">
          <input className="input" placeholder="e.g. Scout" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && create()} />
        </Field>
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
            {busy ? "Creating…" : "Create agent"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** "Chat with your agents": pick who joins (2–6), and the group is named after them. */
export function NewGroupDialog({ open, onClose, preselect = [] }: { open: boolean; onClose: () => void; preselect?: string[] }) {
  const bots = useStore((s) => Object.values(s.bots).filter((b) => !b.hidden));
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    if (open) setPicked(preselect.slice(0, 6));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = picked.map((id) => bots.find((b) => b.id === id)?.name ?? "").filter(Boolean);
  const name = names.length <= 3 ? names.join(names.length === 2 ? " & " : ", ") : `${names.slice(0, 2).join(", ")} & ${names.length - 2} more`;
  const create = async () => {
    setBusy(true);
    try {
      const g = await api.createGroup({ name: name.slice(0, 60), botIds: picked });
      actions.setGroups(await api.groups());
      onClose();
      navigate(`/app/group/${g.id}`);
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 6 ? [...p, id] : p));
  return (
    <Modal open={open} onClose={onClose} title="Chat with your agents" width={540}>
      <div className="flex flex-col items-center pt-2 text-center">
        <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
          <Users size={26} />
        </span>
        <p className="text-[14px] text-muted-foreground">Choose who's joining the conversation.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {bots.map((b) => {
            const on = picked.includes(b.id);
            return (
              <motion.button
                key={b.id}
                type="button"
                layout
                aria-pressed={on}
                onClick={() => toggle(b.id)}
                whileTap={{ scale: 0.96 }}
                className={`flex h-10 items-center gap-2 rounded-full py-1 pr-4 pl-1.5 text-[14px] transition-colors ${on ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-secondary"}`}
              >
                <Avatar bot={b} size={26} />
                {b.name}
                {on && <Check size={13} weight="bold" />}
              </motion.button>
            );
          })}
        </div>
        {bots.length < 2 && <p className="mt-4 text-[13px] text-muted-foreground">Create at least two agents first.</p>}
        <p className="mt-5 text-[12.5px] text-muted-foreground">Your messages wake everyone. Agents wake each other only when they @mention one another.</p>
        <button className="btn btn-primary mt-5 h-11 w-full" disabled={picked.length < 2 || busy} onClick={create}>
          {busy ? "Starting…" : picked.length < 2 ? "Pick at least two" : `Start chat with ${picked.length}`}
        </button>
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
      ...Object.values(bots).map((b) => ({ id: b.id, label: b.name, sub: `@${b.handle}`, icon: <Avatar bot={b} size={22} />, go: () => navigate(`/app/bot/${b.id}`) })),
      ...groups.map((g) => ({ id: g.id, label: g.name, sub: "group", icon: <Hash size={16} />, go: () => navigate(`/app/group/${g.id}`) })),
      { id: "new", label: "New bot", sub: "create", icon: <Plus size={16} />, go: onNewBot },
      { id: "inbox", label: "Notifications", sub: "inbox", icon: <Bell size={16} />, go: () => navigate("/app/inbox") },
      { id: "computer", label: "Computer", sub: "files", icon: <Cpu size={16} />, go: () => navigate("/app/computer") },
      { id: "skills", label: "Skills & memory", sub: "", icon: <Sparkles size={16} />, go: () => navigate("/app/skills") },
      { id: "connect", label: "Marketplace", sub: "connect apps, hire teammates", icon: <Storefront size={16} />, go: () => navigate("/app/settings/marketplace", { state: { fromApp: true } }) },
      { id: "settings", label: "Settings", sub: "", icon: <Settings size={16} />, go: () => navigate("/app/settings/general", { state: { fromApp: true } }) },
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
          className="fixed inset-0 z-50 flex items-start justify-center bg-overlay p-4 pt-[16vh]"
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
            <motion.div initial={{ opacity: 0, y: -12, scaleY: 0.92 }} animate={{ opacity: 1, y: 0, scaleY: 1 }} transition={{ ...morphSpring, delay: 0.04 }} className="glass glass-strong mt-2.5 max-h-[50vh] origin-top overflow-y-auto rounded-2xl p-2">
              {items.map((it, k) => (
                <button key={it.id} onMouseEnter={() => setI(k)} onClick={() => run(k)} className={`relative isolate flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-[15px] transition-colors duration-150 ${k === i ? "text-primary-foreground" : ""}`}>
                  {k === i && <motion.span layoutId="palette-selection" transition={morphSpring} className="absolute inset-0 -z-[1] rounded-2xl bg-primary shadow-[inset_0_1px_0_rgb(255_255_255/0.4)]" />}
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
