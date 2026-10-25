// A project: its Delegate board, its agents and its settings.
import { Activity, CheckCircle2, ChevronDown, CircleSlash, FolderKanban, MessageCircle, Trash2, UserMinus, UserPlus, XCircle } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { modelLabel, type BotSummary, type Project, type Task } from "@shipwith/core";
import { ModelMark, ServiceIcon } from "../components/Brand";
import { DelegateBoard, hhmm, rateOf, usd } from "../components/DelegateBoard";
import { Modal } from "../components/controls";
import { Field, Segmented, timeAgo } from "../components/ui";
import { api } from "../lib/api";
import { actions, board, toast, useStore } from "../lib/store";
import { Page } from "./AppPages";
import { ShipTab } from "../components/coding/ShipTab";

const TABS = ["Board", "Ship", "Agents", "Settings"] as const;
type Tab = (typeof TABS)[number];

export function ProjectPage({ onNewAgent }: { onNewAgent: (projectId: string) => void }) {
  const { id = "" } = useParams();
  const project = useStore((s) => s.projects.find((p) => p.id === id));
  const loaded = useStore((s) => !!s.boards[id]);
  const [tab, setTab] = useState<Tab>("Board");
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    if (id) board.load(id).catch((err) => toast((err as Error).message, "err"));
  }, [id]);
  useEffect(() => setTab("Board"), [id]);

  if (!project) return <Navigate to="/app" replace />;
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="shrink-0 px-5 pt-16 pb-3 sm:px-8 md:pt-8">
        <div className="mx-auto flex max-w-[1040px] flex-wrap items-end gap-3">
          <span className="squircle mb-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-secondary text-[24px] shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_0_0_1px_var(--border)]">{project.emoji}</span>
          <div className="min-w-[180px] flex-1">
            <h1 className="truncate text-[28px] leading-[34px] font-semibold tracking-[-0.045em] sm:text-[34px] sm:leading-[41px]">{project.name}</h1>
            <div className="truncate text-[15px] text-muted-foreground">{project.description || `/${project.slug}`}</div>
          </div>
          <Segmented value={tab} options={TABS} onChange={setTab} className="w-full sm:w-[340px]" />
        </div>
      </header>
      <Page width={1040}>
        {tab === "Board" &&
          (loaded ? (
            <>
              <DelegateBoard projectId={id} onOpenTask={(t) => setOpen(t.id)} onAddAgent={() => onNewAgent(id)} />
              <DoneToday projectId={id} onOpen={(t) => setOpen(t.id)} />
            </>
          ) : (
            <div className="h-[360px] animate-pulse rounded-[18px] bg-muted" />
          ))}
        {tab === "Ship" && <ShipTab project={project} />}
        {tab === "Agents" && <Agents project={project} onNewAgent={() => onNewAgent(id)} />}
        {tab === "Settings" && <Settings project={project} />}
      </Page>
      <TaskDrawer projectId={id} taskId={open} onClose={() => setOpen(null)} />
    </div>
  );
}

// ---------------------------------------------------------------- done today

function DoneToday({ projectId, onOpen }: { projectId: string; onOpen: (t: Task) => void }) {
  const tasks = useStore((s) => s.boards[projectId]?.tasks ?? []);
  const bots = useStore((s) => s.bots);
  const [show, setShow] = useState(true);
  const done = useMemo(() => tasks.filter((t) => t.finishedAt).sort((a, b) => b.finishedAt! - a.finishedAt!), [tasks]);
  if (!done.length) return null;
  const spent = done.reduce((s, t) => s + (t.cost ?? 0), 0);
  return (
    <section className="mt-6">
      <button className="flex w-full items-center gap-2 px-1 pb-2 text-[15px] text-muted-foreground hover:text-foreground" onClick={() => setShow((v) => !v)}>
        <ChevronDown size={16} className={`transition-transform ${show ? "" : "-rotate-90"}`} />
        Done today <span className="text-tertiary">· {done.length}</span>
        <span className="ml-auto tabular-nums">{usd(spent)} spent</span>
      </button>
      <AnimatePresence initial={false}>
        {show && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="divide-y divide-[var(--bd-line)] overflow-hidden rounded-[14px] bg-[var(--bd-panel)] shadow-[0_0_0_1px_var(--bd-line)]">
              {done.map((t) => {
                const took = t.startedAt && t.finishedAt ? (t.finishedAt - t.startedAt) / 60_000 : null;
                return (
                  <button key={t.id} onClick={() => onOpen(t)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted">
                    <StatusIcon status={t.status} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{t.title}</span>
                      <span className="block truncate text-[13px] text-muted-foreground">
                        {t.botId && bots[t.botId] ? bots[t.botId].name : "Removed agent"} · {timeAgo(t.finishedAt!)}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-[13px] text-muted-foreground tabular-nums">
                      {took != null && (
                        <span className={took > t.estimateMin ? "text-foreground-2" : ""}>
                          {took < 1 ? "<1" : Math.round(took)}m <span className="text-tertiary">/ ~{t.estimateMin}m</span>
                        </span>
                      )}
                      <span className="block">{usd(t.cost ?? 0)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function StatusIcon({ status }: { status: Task["status"] }) {
  if (status === "done") return <CheckCircle2 size={18} className="shrink-0 text-[var(--bd-green)]" />;
  if (status === "failed") return <XCircle size={18} className="shrink-0 text-[var(--destructive)]" />;
  return <CircleSlash size={18} className="shrink-0 text-tertiary" />;
}

const STATUS_LABEL: Record<Task["status"], string> = { unassigned: "Unassigned", queued: "Queued", running: "Running", done: "Done", failed: "Failed", cancelled: "Cancelled" };

// ---------------------------------------------------------------- task drawer

function TaskDrawer({ projectId, taskId, onClose }: { projectId: string; taskId: string | null; onClose: () => void }) {
  const task = useStore((s) => s.boards[projectId]?.tasks.find((t) => t.id === taskId));
  const agent = useStore((s) => (task?.botId ? s.bots[task.botId] : undefined));
  const bots = useStore((s) => s.bots);
  const agents = useMemo(() => Object.values(bots).filter((b) => b.projectId === projectId && !b.hidden).sort((a, b) => a.createdAt - b.createdAt), [bots, projectId]);
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: "", body: "", estimate: "" });
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (task) setForm({ title: task.title, body: task.body, estimate: String(task.estimateMin) });
  }, [taskId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (task?.status !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [task?.status]);
  if (!task) return <Modal open={false} onClose={onClose} title="Task">{null}</Modal>;

  const open = task.status === "unassigned" || task.status === "queued";
  const dirty = form.title.trim() !== task.title || form.body !== task.body || Number(form.estimate) !== task.estimateMin;
  const save = async () => {
    await board.updateTask(projectId, task.id, { title: form.title.trim() || task.title, body: form.body, estimateMin: Number(form.estimate) || task.estimateMin });
    onClose();
  };
  const elapsed = task.startedAt ? Math.round(((task.finishedAt ?? now) - task.startedAt) / 1000) : null;
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const est = agent ? task.estimateMin * rateOf(agent) : null;

  return (
    <Modal open={!!taskId} onClose={onClose} title={STATUS_LABEL[task.status]} width={560}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          {task.services.map((s) => (
            <ServiceIcon key={s} name={s} size={15} />
          ))}
          {agent ? (
            <span>
              {task.status === "running" ? "Running on" : task.status === "queued" ? "Queued on" : "Done by"} <span className="font-medium text-foreground">{agent.name}</span>
            </span>
          ) : (
            <span>Not assigned</span>
          )}
          {task.createdBy !== "user" && <span>· added by {task.createdBy}</span>}
        </div>

        {(task.status === "running" || task.finishedAt) && (
          <div className="grid grid-cols-3 gap-2">
            <Stat label={task.finishedAt ? "Took" : "Elapsed"} value={elapsed != null ? fmt(elapsed) : "—"} sub={`est ~${task.estimateMin}m`} />
            <Stat label="Cost" value={task.cost != null ? usd(task.cost) : est != null ? `~${usd(est)}` : "—"} sub={task.cost != null ? "measured" : "estimated"} />
            <Stat label={task.finishedAt ? "Finished" : "Started"} value={hhmm((task.finishedAt ?? task.startedAt)!)} sub={timeAgo((task.finishedAt ?? task.startedAt)!)} />
          </div>
        )}

        {task.summary && <div className="rounded-[14px] bg-muted px-4 py-3 text-[14px] leading-relaxed whitespace-pre-wrap text-foreground-2 shadow-[inset_0_0_0_1px_var(--border)]">{task.summary}</div>}

        {open && agents.length > 0 && (
          // The same as dragging the card onto an agent, for touch screens and keyboards.
          <div>
            <span className="label">{task.status === "queued" ? "Move to" : "Assign to"}</span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {agents.map((a) => (
                <button
                  key={a.id}
                  disabled={a.id === task.botId}
                  onClick={() => board.assign(projectId, task, a.id).then(onClose)}
                  className="flex items-center gap-2 rounded-[12px] bg-muted py-1.5 pr-3 pl-1.5 text-[14px] shadow-[inset_0_0_0_1px_var(--border)] transition-colors hover:bg-secondary disabled:opacity-50"
                >
                  <ModelMark model={a.model} emoji={a.emoji} size={24} />
                  {a.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {open ? (
          <>
            <Field label="Title">
              <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field label="Details" hint="What done looks like. The agent sees this with the title.">
              <textarea className="input min-h-28 text-[14px]" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
            </Field>
            <Field label="Estimate (minutes)">
              <input className="input w-32" type="number" min={1} max={600} value={form.estimate} onChange={(e) => setForm({ ...form, estimate: e.target.value })} />
            </Field>
          </>
        ) : (
          <div>
            <div className="text-[18px] font-semibold tracking-[-0.02em]">{task.title}</div>
            {task.body && <p className="mt-1 text-[14px] whitespace-pre-wrap text-muted-foreground">{task.body}</p>}
          </div>
        )}

        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          {agent && task.status !== "unassigned" && task.status !== "queued" && (
            <button className="btn btn-outline" onClick={() => navigate(`/app/bot/${agent.id}`)}>
              <MessageCircle size={15} /> Open {agent.name}'s chat
            </button>
          )}
          {agent && task.runId && (
            <button className="btn btn-outline" onClick={() => navigate(`/app/bot/${agent.id}/run/${task.runId}`)}>
              <Activity size={15} /> View trace
            </button>
          )}
          {task.status === "queued" && (
            <button className="btn btn-outline" onClick={() => board.unassign(projectId, task).then(onClose)}>
              Move to Unassigned
            </button>
          )}
          <button
            className="btn btn-ghost text-[var(--destructive)]"
            onClick={async () => {
              if (task.status === "running" && !confirm("Stop the agent and delete this task?")) return;
              await board.deleteTask(projectId, task.id);
              onClose();
            }}
          >
            <Trash2 size={15} /> {task.status === "running" ? "Stop and delete" : "Delete"}
          </button>
          {open && (
            <button className="btn btn-primary ml-auto" disabled={!dirty} onClick={save}>
              Save
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-[14px] bg-muted px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--border)]">
      <div className="text-[12px] text-muted-foreground">{label}</div>
      <div className="text-[18px] font-semibold tabular-nums">{value}</div>
      <div className="text-[12px] text-tertiary">{sub}</div>
    </div>
  );
}

// ---------------------------------------------------------------- agents

function Agents({ project, onNewAgent }: { project: Project; onNewAgent: () => void }) {
  const bots = useStore((s) => s.bots);
  const projects = useStore((s) => s.projects);
  const navigate = useNavigate();
  const mine = Object.values(bots).filter((b) => b.projectId === project.id).sort((a, b) => a.createdAt - b.createdAt);
  const others = Object.values(bots).filter((b) => b.projectId !== project.id && !b.hidden);
  const move = async (b: BotSummary, projectId: string | null) => {
    try {
      actions.upsertBot(await api.updateBot(b.id, { projectId }));
    } catch (err) {
      toast((err as Error).message, "err");
    }
  };
  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-[18px] bg-[var(--bd-panel)] shadow-[0_0_0_1px_var(--bd-line)]">
        {mine.length === 0 && <div className="px-5 py-8 text-center text-[15px] text-muted-foreground">No agents yet. Add one below, or move an existing one here.</div>}
        {mine.map((b) => (
          <div key={b.id} className="flex items-center gap-3 border-b border-[var(--bd-line)] px-4 py-3 last:border-0">
            <ModelMark model={b.model} emoji={b.emoji} size={36} />
            <button className="min-w-0 flex-1 text-left" onClick={() => navigate(`/app/bot/${b.id}`)}>
              <span className="block truncate text-[15px] font-medium">{b.name}</span>
              <span className="block truncate text-[13px] text-muted-foreground">
                {modelLabel(b.model)} · {usd(rateOf(b))}/min · {b.role.split("\n")[0] || `@${b.handle}`}
              </span>
            </button>
            <button className="btn btn-ghost btn-icon h-9 w-9" title="Remove from project" aria-label={`Remove ${b.name} from project`} onClick={() => move(b, null)}>
              <UserMinus size={16} />
            </button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" onClick={onNewAgent}>
          <UserPlus size={16} /> New agent
        </button>
        {others.length > 0 && (
          <select
            className="input w-auto"
            value=""
            onChange={(e) => {
              const b = bots[e.target.value];
              if (b) move(b, project.id);
            }}
          >
            <option value="">Move an agent here…</option>
            {others.map((b) => (
              <option key={b.id} value={b.id}>
                {b.emoji} {b.name}
                {b.projectId ? ` (from ${projects.find((p) => p.id === b.projectId)?.name ?? "another project"})` : ""}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className="text-[13px] text-muted-foreground">An agent belongs to one project at a time. Moving it sends its queued tasks back to Unassigned; a task it's running finishes first.</p>
    </div>
  );
}

// ---------------------------------------------------------------- settings

const EMOJIS = ["📁", "🚀", "🛠️", "📣", "🧪", "💼", "🎨", "📈", "🧭", "🗂️", "🔬", "🏗️"];

function Settings({ project }: { project: Project }) {
  const navigate = useNavigate();
  const supabase = useStore((s) => s.supabase);
  const initial = () => ({ name: project.name, emoji: project.emoji, description: project.description, defaultModel: project.defaultModel ?? "", supabaseRef: project.supabaseRef ?? "" });
  const [form, setForm] = useState(initial);
  useEffect(() => setForm(initial()), [project.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    await board.updateProject(project.id, {
      name: form.name.trim() || project.name,
      emoji: form.emoji,
      description: form.description,
      defaultModel: form.defaultModel.trim() || null,
      ...(supabase?.configured ? { supabaseRef: form.supabaseRef || null } : {}),
    });
    toast("Saved", "ok");
  };
  const remove = async () => {
    if (!confirm(`Delete ${project.name}? Its tasks are deleted and running ones stop. Its agents stay, without a project.`)) return;
    await board.deleteProject(project.id);
    navigate("/app");
  };
  return (
    <div className="max-w-[560px] space-y-4">
      <Field label="Icon">
        <div className="flex flex-wrap gap-1.5">
          {EMOJIS.map((e) => (
            <button key={e} onClick={() => setForm({ ...form, emoji: e })} className={`flex h-10 w-10 items-center justify-center rounded-[12px] text-[20px] transition-colors ${form.emoji === e ? "bg-secondary shadow-[0_0_0_2px_var(--foreground)]" : "bg-muted hover:bg-secondary"}`}>
              {e}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Name">
        <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </Field>
      <Field label="Description" hint="Every agent in the project sees this in its instructions.">
        <textarea className="input min-h-24 text-[14px]" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </Field>
      <Field label="Default model for new agents (OpenRouter id)" hint="Leave empty for the server default.">
        <input className="input font-mono text-[12.5px]" placeholder="anthropic/claude-sonnet-4.5" value={form.defaultModel} onChange={(e) => setForm({ ...form, defaultModel: e.target.value })} />
      </Field>
      <Field
        label="Database"
        hint={
          supabase?.configured ? (
            "Agents in this project use this Supabase project when you say @Supabase."
          ) : (
            <>
              Connect Supabase in <Link className="underline" to="/app/connect">Connect Apps</Link> to link a database.
            </>
          )
        }
      >
        <select className="input" disabled={!supabase?.configured} value={form.supabaseRef} onChange={(e) => setForm({ ...form, supabaseRef: e.target.value })}>
          <option value="">None</option>
          {(supabase?.projects ?? []).map((p) => (
            <option key={p.ref} value={p.ref}>
              {p.name} ({p.region})
            </option>
          ))}
        </select>
      </Field>
      <div className="flex gap-2">
        <button className="btn btn-primary" onClick={save}>
          Save changes
        </button>
        <button className="btn btn-ghost ml-auto text-[var(--destructive)]" onClick={remove}>
          <Trash2 size={15} /> Delete project
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- new project

export function NewProjectDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = useState({ name: "", emoji: "🚀", description: "" });
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    if (open) setForm({ name: "", emoji: "🚀", description: "" });
  }, [open]);
  const create = async () => {
    if (!form.name.trim()) return;
    setBusy(true);
    try {
      const p = await board.createProject({ name: form.name.trim(), emoji: form.emoji, description: form.description });
      onClose();
      navigate(`/app/project/${p.id}`);
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="New project">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {EMOJIS.map((e) => (
            <button key={e} onClick={() => setForm({ ...form, emoji: e })} className={`flex h-10 w-10 items-center justify-center rounded-[12px] text-[20px] transition-colors ${form.emoji === e ? "bg-secondary shadow-[0_0_0_2px_var(--foreground)]" : "bg-muted hover:bg-secondary"}`}>
              {e}
            </button>
          ))}
        </div>
        <Field label="Name">
          <input className="input" autoFocus placeholder="e.g. acme-webapp" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && create()} />
        </Field>
        <Field label="What it's about" hint="Optional. Every agent in the project sees this.">
          <textarea className="input min-h-20 text-[14px]" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <FolderKanban size={14} /> Projects group agents and give them a shared board of tasks.
        </p>
        <div className="flex justify-end gap-2">
          <button className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={!form.name.trim() || busy} onClick={create}>
            {busy ? "Creating…" : "Create project"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
