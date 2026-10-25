import { ArrowLeft, Check, Copy, File, Folder, Hash, Inbox, KeyRound, Mail, MessageCircle, Moon, Plus, RefreshCw, Send, Sparkles, Terminal, Trash2 } from "@/components/icons";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { MemoryItem, Skill } from "@shipwith/core";
import { ApprovalCard, Composer } from "../components/Chat";
import { SupabaseMark } from "../components/MigrationCard";
import { Markdown } from "../components/Markdown";
import { Avatar, clock, Empty, Field, Thinking } from "../components/ui";
import { AppleLogo, GoogleLogo, SlackIcon } from "@/components/Brand";
import { api, type ConnectorInfo, type GoogleStatus, type OpenRouterStatus, type SignInMethods } from "../lib/api";
import { CodeAndDeployCards } from "../components/coding/ConnectCards";
import { startOpenRouterConnect, takeOpenRouterVerifier } from "../lib/openrouter";
import { actions, toast, useStore } from "../lib/store";

/** iOS-style large title header. */
export function PageHeader({ title, sub, icon, actions: right }: { title: string; sub?: string; icon: ReactNode; actions?: ReactNode }) {
  return (
    <header className="shrink-0 px-5 pt-16 pb-2 sm:px-8 md:pt-8">
      <div className="mx-auto flex max-w-[860px] items-end gap-3">
        <span className="squircle mb-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.4),0_6px_16px_-8px_rgb(255_255_255/0.25)]">{icon}</span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[28px] leading-[34px] font-semibold tracking-[-0.045em] sm:text-[34px] sm:leading-[41px]">{title}</h1>
          {sub && <div className="truncate text-[15px] text-muted-foreground">{sub}</div>}
        </div>
        {right}
      </div>
    </header>
  );
}

export function Page({ children, width = 860 }: { children: ReactNode; width?: number }) {
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full px-4 pt-4 pb-12 sm:px-8" style={{ maxWidth: width }}>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- inbox

export function InboxPage() {
  const approvals = useStore((s) => s.approvals);
  const bots = useStore((s) => s.bots);
  const navigate = useNavigate();
  const unread = Object.values(bots).filter((b) => b.unread > 0);
  return (
    <div className="flex h-full flex-1 flex-col">
      <PageHeader title="Inbox" sub="Decisions your bots are waiting on, and what's new" icon={<Inbox size={21} strokeWidth={2.2} />} />
      <Page>
        <h2 className="section-label mb-2 pl-4">Needs your approval · {approvals.length}</h2>
        <div className="space-y-3">
          {approvals.map((a) => (
            <ApprovalCard key={a.id} approval={a} />
          ))}
          {approvals.length === 0 && <div className="rounded-[var(--radius-xl)] border border-dashed border-strong p-6 text-center text-sm text-muted-foreground">Nothing waiting. Sensitive actions that Auto Review flags show up here, and on Telegram or Slack if they're connected.</div>}
        </div>
        <h2 className="section-label mt-8 mb-2 pl-4">Unread</h2>
        <div className="space-y-1.5">
          {unread.map((b) => (
            <button key={b.id} onClick={() => navigate(`/app/bot/${b.id}`)} className="flex w-full items-center gap-3 rounded-[16px] bg-card shadow-[0_0_0_0.5px_var(--border)] px-3 py-2.5 text-left hover:border-strong">
              <Avatar emoji={b.emoji} color={b.color} size={28} />
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-medium">{b.name}</span>
                <span className="block truncate text-[12.5px] text-muted-foreground">{b.lastMessage?.text}</span>
              </span>
              <span className="rounded-full bg-primary px-2 text-[11px] leading-5 font-semibold text-primary-foreground">{b.unread}</span>
            </button>
          ))}
          {unread.length === 0 && <div className="text-sm text-muted-foreground">You're all caught up.</div>}
        </div>
      </Page>
    </div>
  );
}

// ---------------------------------------------------------------- group

export function GroupPage() {
  const { id = "" } = useParams();
  const group = useStore((s) => s.groups.find((g) => g.id === id));
  const messages = useStore((s) => s.groupMessages[id]);
  const bots = useStore((s) => s.bots);
  const navigate = useNavigate();
  useEffect(() => {
    if (id) actions.loadGroup(id).catch(() => {});
  }, [id]);
  if (!group) return <Empty icon={<Hash size={18} />} title="Group not found" />;
  const members = group.botIds.map((b) => bots[b]).filter(Boolean);
  const working = members.filter((m) => m.status === "working");
  return (
    <div className="relative flex h-full min-w-0 flex-1 flex-col">
      <PageHeader
        title={group.name}
        sub={members.map((m) => m.name).join(", ")}
        icon={<Hash size={21} strokeWidth={2.2} />}
        actions={
          <button
            className="btn btn-outline btn-icon h-10 w-10"
            aria-label="Delete group"
            onClick={async () => {
              if (!confirm(`Delete group ${group.name}?`)) return;
              await api.deleteGroup(group.id);
              actions.setGroups(await api.groups());
              navigate("/app");
            }}
          >
            <Trash2 size={15} />
          </button>
        }
      />
      <div className="scroll-edge flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[760px] space-y-5 px-4 pt-6 pb-40 sm:px-6">
          {messages?.length === 0 && (
            <Empty icon={<MessageCircle size={18} />} title="A room for your bots">
              Every member sees your messages. They hand off to each other with @mentions, like <span className="font-mono">@{members[1]?.handle ?? "scout"}</span>.
            </Empty>
          )}
          {messages?.map((m) => {
            const b = m.botId ? bots[m.botId] : null;
            if (m.kind === "user")
              return (
                <div key={m.id} className="rise flex justify-end">
                  <div className="bubble-me max-w-[82%] px-4 py-2.5 text-[16px] leading-[1.38] whitespace-pre-wrap">{m.text}</div>
                </div>
              );
            return (
              <div key={m.id} className="rise flex gap-3">
                {b ? <Avatar emoji={b.emoji} color={b.color} size={30} /> : <span className="h-[30px] w-[30px]" />}
                <div className="min-w-0 flex-1">
                  <div className="mb-1 text-[13px]">
                    <span className="font-semibold">{b?.name ?? m.author}</span> <span className="text-[12px] text-tertiary">{clock(m.createdAt)}</span>
                  </div>
                  <div className="bubble-them inline-block max-w-full px-4 py-2.5">
                    <Markdown text={m.text} />
                  </div>
                </div>
              </div>
            );
          })}
          {working.length > 0 && <Thinking label={`${working.map((w) => w.name).join(", ")} working`} />}
        </div>
      </div>
      <Composer
        placeholder={`Message ${group.name}`}
        onSend={async (t) => {
          try {
            await api.sendGroup(group.id, t);
          } catch (err) {
            toast((err as Error).message, "err");
          }
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------- computer

export function ComputerPage() {
  const [status, setStatus] = useState<{ provider: string; state: string; detail?: string } | null>(null);
  const [path, setPath] = useState("/workspace");
  const [items, setItems] = useState<{ name: string; type: "file" | "dir"; size?: number }[] | null>(null);
  const [file, setFile] = useState<{ path: string; content: string } | null>(null);
  const [err, setErr] = useState("");
  const load = async (p = path) => {
    setErr("");
    setFile(null);
    try {
      setItems(await api.files(p));
    } catch (e) {
      setItems([]);
      setErr((e as Error).message);
    }
  };
  useEffect(() => {
    api.computer().then(setStatus);
  }, []);
  useEffect(() => {
    load(path);
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  const crumbs = path.split("/").filter(Boolean);
  return (
    <div className="flex h-full flex-1 flex-col">
      <PageHeader
        title="Computer"
        sub="One always-on Linux machine, shared by every bot on your account"
        icon={<Terminal size={21} strokeWidth={2.2} />}
        actions={
          <button className="btn btn-ghost h-8 w-8 p-0" onClick={() => { load(); api.computer().then(setStatus); }} aria-label="Refresh">
            <RefreshCw size={15} />
          </button>
        }
      />
      <Page width={960}>
        <div className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] mb-5 flex flex-wrap items-center gap-4 p-4">
          <span className={`h-2.5 w-2.5 rounded-full ${status?.state === "running" ? "bg-success" : "bg-muted"}`} />
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-medium capitalize">{status ? `${status.state} · ${status.provider}` : "Checking…"}</div>
            <div className="text-[12.5px] text-muted-foreground">{status?.detail}</div>
          </div>
          {status?.provider === "cloudflare-container" && status.state === "running" && (
            <button className="btn btn-outline h-8" onClick={async () => { await api.sleepComputer(); setStatus(await api.computer()); toast("Computer is going to sleep"); }}>
              <Moon size={14} /> Sleep now
            </button>
          )}
        </div>
        <div className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] overflow-hidden">
          <div className="flex items-center gap-1 border-b border-border px-3 py-2 font-mono text-[12.5px]">
            <button className="rounded px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => setPath("/")}>/</button>
            {crumbs.map((c, i) => (
              <span key={i} className="flex items-center gap-1">
                <button className="rounded px-1.5 py-0.5 hover:bg-muted" onClick={() => setPath(`/${crumbs.slice(0, i + 1).join("/")}`)}>{c}</button>
                {i < crumbs.length - 1 && <span className="text-muted-foreground">/</span>}
              </span>
            ))}
          </div>
          {file ? (
            <div>
              <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-[12.5px]">
                <button className="btn btn-ghost h-7 px-2" onClick={() => setFile(null)}><ArrowLeft size={13} /> Back</button>
                <span className="font-mono text-muted-foreground">{file.path}</span>
              </div>
              <pre className="max-h-[60vh] overflow-auto p-4 font-mono text-[12.5px] whitespace-pre-wrap">{file.content}</pre>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {path !== "/" && (
                <button className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-[13px] text-muted-foreground hover:bg-muted" onClick={() => setPath(path.split("/").slice(0, -1).join("/") || "/")}>
                  <ArrowLeft size={14} /> ..
                </button>
              )}
              {items?.map((it) => (
                <button
                  key={it.name}
                  className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-[13px] hover:bg-muted"
                  onClick={async () => {
                    const p = `${path === "/" ? "" : path}/${it.name}`;
                    if (it.type === "dir") setPath(p);
                    else setFile(await api.file(p));
                  }}
                >
                  {it.type === "dir" ? <Folder size={15} className="text-primary" /> : <File size={15} className="text-muted-foreground" />}
                  <span className="flex-1 font-mono text-[12.5px]">{it.name}</span>
                  {it.size != null && <span className="text-[11.5px] text-muted-foreground">{it.size < 1024 ? `${it.size} B` : `${(it.size / 1024).toFixed(1)} KB`}</span>}
                </button>
              ))}
              {items?.length === 0 && <div className="px-4 py-8 text-center text-sm text-muted-foreground">{err || "Empty. Ask a bot to make something."}</div>}
            </div>
          )}
        </div>
      </Page>
    </div>
  );
}

// ---------------------------------------------------------------- skills & shared memory

export function SkillsPage() {
  const [skills, setSkills] = useState<Skill[] | null>(null);
  const [shared, setShared] = useState<MemoryItem[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<{ name: string; description: string; body: string } | null>(null);
  const load = () => {
    api.skills().then(setSkills);
    api.sharedMemory().then(setShared);
  };
  useEffect(load, []);
  return (
    <div className="flex h-full flex-1 flex-col">
      <PageHeader title="Skills & memory" sub="Reusable playbooks and facts every bot on your account can use" icon={<Sparkles size={21} strokeWidth={2.2} />} actions={<button className="btn btn-primary h-8" onClick={() => setForm({ name: "", description: "", body: "" })}><Plus size={14} /> Skill</button>} />
      <Page>
        {form && (
          <div className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] mb-5 space-y-3 p-4">
            <Field label="Name"><input className="input font-mono" placeholder="weekly-report" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="When to use it"><input className="input" placeholder="Compile the weekly metrics report" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            <Field label="Instructions (Markdown)"><textarea className="input min-h-40 font-mono text-[12.5px]" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
            <div className="flex justify-end gap-2">
              <button className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={async () => { try { await api.addSkill(form); setForm(null); load(); } catch (e) { toast((e as Error).message, "err"); } }}>Save skill</button>
            </div>
          </div>
        )}
        <h2 className="section-label mb-2 pl-4">Skills · {skills?.length ?? 0}</h2>
        <div className="space-y-2">
          {skills?.map((s) => (
            <div key={s.id} className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] overflow-hidden">
              <button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => setOpen(open === s.id ? null : s.id)}>
                <Sparkles size={15} className="text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-[13px] font-medium">{s.name}</span>
                  <span className="block truncate text-[12.5px] text-muted-foreground">{s.description}</span>
                </span>
                <span className="text-[11.5px] text-muted-foreground">by {s.createdBy ?? "you"}</span>
              </button>
              {open === s.id && (
                <div className="border-t border-border px-4 py-3">
                  <Markdown text={s.body} />
                  <button className="btn btn-ghost mt-3 h-7 px-2 text-[12px] text-destructive" onClick={async () => { await api.deleteSkill(s.id); load(); }}><Trash2 size={12} /> Delete</button>
                </div>
              )}
            </div>
          ))}
          {skills?.length === 0 && <div className="rounded-[var(--radius-xl)] border border-dashed border-strong p-6 text-center text-sm text-muted-foreground">No skills yet. After a bot finishes a task you'll want again, ask it to "save that as a skill".</div>}
        </div>
        <h2 className="section-label mt-8 mb-2 pl-4">Shared memory · {shared?.length ?? 0}</h2>
        <div className="space-y-1.5">
          {shared?.map((m) => (
            <div key={m.id} className="group flex items-start gap-2 rounded-[16px] bg-card shadow-[0_0_0_0.5px_var(--border)] px-3 py-2.5 text-[13px]">
              <span className="flex-1">{m.content}</span>
              <button className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" onClick={async () => { await api.deleteShared(m.id); load(); }} aria-label="Forget"><Trash2 size={13} className="text-muted-foreground hover:text-destructive" /></button>
            </div>
          ))}
          {shared?.length === 0 && <div className="text-sm text-muted-foreground">Facts every bot should know land here.</div>}
        </div>
      </Page>
    </div>
  );
}

// ---------------------------------------------------------------- connectors

function CopyField({ value, label }: { value: string; label: string }) {
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <input className="input font-mono text-[11.5px]" readOnly value={value} />
        <button className="btn btn-outline h-10 w-10 p-0" onClick={() => navigator.clipboard.writeText(value).then(() => toast("Copied"))} aria-label={`Copy ${label}`}><Copy size={14} /></button>
      </div>
    </Field>
  );
}

function Links({ info, kind, onChange }: { info: ConnectorInfo; kind: string; onChange: () => void }) {
  const bots = useStore((s) => Object.values(s.bots));
  if (info.links.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <span className="label">{kind === "telegram" ? "Linked chats" : "Channels"}</span>
      {info.links.map((l) => (
        <div key={l.id} className="flex flex-wrap items-center gap-2 rounded-[16px] bg-card shadow-[0_0_0_0.5px_var(--border)]-2 px-3 py-2 text-[13px]">
          <span className="min-w-0 flex-1 truncate font-medium">{l.label || l.externalId}</span>
          <select className="input h-8 w-auto text-[12.5px]" value={l.activeBotId ?? ""} onChange={async (e) => { await api.updateLink(l.id, { activeBotId: e.target.value }); onChange(); }}>
            <option value="">Default bot</option>
            {bots.map((b) => <option key={b.id} value={b.id}>{b.emoji} {b.name}</option>)}
          </select>
          <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <input type="checkbox" checked={l.proactive} onChange={async () => { await api.updateLink(l.id, { proactive: !l.proactive }); onChange(); }} /> proactive
          </label>
          <button onClick={async () => { await api.deleteLink(l.id); onChange(); }} aria-label="Unlink"><Trash2 size={13} className="text-muted-foreground hover:text-destructive" /></button>
        </div>
      ))}
    </div>
  );
}

const money = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`;

/** Bring-your-own OpenRouter key: one-click OAuth, or paste a key. */
function OpenRouterCard() {
  const [s, setS] = useState<OpenRouterStatus | null>(null);
  const [key, setKey] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [busy, setBusy] = useState("");
  const load = async () => {
    setS(await api.openrouterKey());
    actions.setMe(await api.me());
  };
  useEffect(() => {
    api.openrouterKey().then(setS);
  }, []);
  const run = async (k: string, fn: () => Promise<unknown>) => {
    setBusy(k);
    try {
      await fn();
      await load();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy("");
    }
  };
  const own = !!s?.last4;
  const sub = own
    ? `Connected · key …${s.last4}${s.source === "oauth" ? " · via OpenRouter login" : ""}`
    : s?.sharedKey
      ? "Running on this server's shared key. Connect your own to use your OpenRouter credits."
      : "Required. Your bots run on your own OpenRouter key, so you pay model providers directly.";
  return (
    <section className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] space-y-4 p-5">
      <div className="flex items-center gap-3">
        <span className="avatar-shape flex h-11 w-11 items-center justify-center bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.45)]"><Sparkles size={20} strokeWidth={2.3} /></span>
        <div className="flex-1">
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">OpenRouter</h2>
          <p className="text-[12.5px] text-muted-foreground">{s ? sub : "Model access for your bots."}</p>
        </div>
        {own && s.valid !== false && <span className="chip text-success"><Check size={12} /> connected</span>}
      </div>
      {own && s.valid === false && <p className="text-[13px] text-destructive">OpenRouter no longer accepts this key. Reconnect to wake your bots.</p>}
      {own && s.usage != null && (
        <p className="text-[13px] text-foreground-2">
          {money(s.usage)} used{s.limit != null ? ` of a ${money(s.limit)} limit` : ""} · manage at{" "}
          <a className="underline" href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">openrouter.ai/keys</a>
        </p>
      )}
      {s && (!own || replacing) && (
        <div className="space-y-3">
          <button className="btn btn-primary h-10 w-full" disabled={busy === "oauth"} onClick={() => { setBusy("oauth"); startOpenRouterConnect(s.authUrl).catch((e) => { toast((e as Error).message, "err"); setBusy(""); }); }}>
            {own ? "Reconnect with OpenRouter" : "Connect OpenRouter"}
          </button>
          <div className="flex gap-2">
            <input className="input font-mono text-[12.5px]" type="password" autoComplete="off" placeholder="or paste a key: sk-or-…" value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn btn-outline h-10" disabled={!key.trim() || busy === "paste"} onClick={() => run("paste", async () => { await api.setOpenrouterKey(key.trim()); setKey(""); setReplacing(false); toast("OpenRouter key saved"); })}>Save</button>
          </div>
          <p className="text-[12px] text-muted-foreground">Keys are encrypted at rest and only used for your bots' model calls.</p>
        </div>
      )}
      {own && !replacing && (
        <div className="flex gap-2">
          <button className="btn btn-ghost h-8 text-[12.5px]" onClick={() => setReplacing(true)}>Use a different key</button>
          <button className="btn btn-ghost h-8 text-[12.5px] text-destructive" onClick={() => run("del", () => api.removeOpenrouterKey())}>Disconnect</button>
        </div>
      )}
    </section>
  );
}

const GOOGLE_RESULT: Record<string, [string, "ok" | "err"]> = {
  connected: ["Google connected", "ok"],
  denied: ["Google access wasn't granted", "err"],
  expired: ["That Google sign-in expired. Try again.", "err"],
  error: ["Couldn't connect Google. Try again.", "err"],
};

/** Gmail (send only), Drive and Docs for the bots, through one Google account. */
function GoogleCard() {
  const [s, setS] = useState<GoogleStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    api.google().then(setS);
    const result = GOOGLE_RESULT[params.get("google") ?? ""];
    if (result) {
      toast(...result);
      params.delete("google");
      setParams(params, { replace: true });
    }
  }, []);
  if (!s?.available) return null;
  const services = [s.gmail && "Gmail", s.drive && "Drive", s.docs && "Docs"].filter(Boolean).join(" · ");
  return (
    <section className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] space-y-4 p-5">
      <div className="flex items-center gap-3">
        <span className="avatar-shape flex h-11 w-11 items-center justify-center bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.45)]"><Mail size={20} strokeWidth={2.3} /></span>
        <div className="flex-1">
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Google</h2>
          <p className="text-[12.5px] text-muted-foreground">{s.configured ? `${s.email}${services ? ` · ${services}` : ""}` : "Let your bots send email for you, and read and write Docs."}</p>
        </div>
        {s.configured && <span className="chip text-success"><Check size={12} /> connected</span>}
      </div>
      {s.configured ? (
        <>
          <p className="text-[12.5px] text-muted-foreground">Ask a bot things like "email Alice the meeting notes" or "write this up as a Doc". Sending email always asks you first, and shipwith never reads your inbox.</p>
          <button className="btn btn-ghost h-8 text-[12.5px] text-destructive" onClick={async () => { await api.removeConnector("google"); setS(await api.google()); }}>Disconnect Google</button>
        </>
      ) : (
        <>
          <button className="btn btn-primary h-10 w-full" disabled={busy} onClick={async () => { setBusy(true); try { location.assign((await api.startGoogle()).url); } catch (e) { toast((e as Error).message, "err"); setBusy(false); } }}>
            Connect Google
          </button>
          <p className="text-[12px] text-muted-foreground">shipwith only sees Drive files it creates or you open with it. See the <a className="underline" href="/privacy">privacy policy</a>.</p>
        </>
      )}
    </section>
  );
}

function SupabaseCard() {
  const s = useStore((st) => st.supabase);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] space-y-4 p-5">
      <div className="flex items-center gap-3">
        <span className="avatar-shape flex h-11 w-11 items-center justify-center bg-[var(--bd-card)] shadow-[inset_0_0_0_1px_var(--border)]">
          <SupabaseMark size={22} />
        </span>
        <div className="flex-1">
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Supabase</h2>
          <p className="text-[12.5px] text-muted-foreground">
            {s?.configured ? `${s.projects?.length ?? 0} project${s.projects?.length === 1 ? "" : "s"}: ${(s.projects ?? []).map((p) => p.name).join(", ")}` : "Let your bots read your databases and run migrations you can watch live."}
          </p>
        </div>
        {s?.configured && (
          <span className="chip text-success">
            <Check size={12} /> connected
          </span>
        )}
      </div>
      {s?.configured ? (
        <>
          <p className="text-[12.5px] text-muted-foreground">Type @Supabase in any chat. Agents dry-run every migration first, and applying one asks Auto Review. Link a database to a project in its Settings so its agents use it by default.</p>
          <div className="flex gap-2">
            <button className="btn btn-outline h-8 text-[12.5px]" disabled={busy} onClick={() => run(async () => actions.setSupabase(await api.refreshSupabase()))}>
              <RefreshCw size={13} /> Refresh projects
            </button>
            <button className="btn btn-ghost h-8 text-[12.5px] text-destructive" disabled={busy} onClick={() => run(async () => { await api.removeConnector("supabase"); actions.setSupabase({ configured: false }); })}>
              Disconnect Supabase
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex gap-2">
            <input className="input font-mono text-[12.5px]" type="password" autoComplete="off" placeholder="sbp_…" value={token} onChange={(e) => setToken(e.target.value)} />
            <button
              className="btn btn-primary h-10 shrink-0"
              disabled={!token.trim() || busy}
              onClick={() =>
                run(async () => {
                  actions.setSupabase(await api.connectSupabase(token.trim()));
                  setToken("");
                  toast("Supabase connected", "ok");
                })
              }
            >
              Connect
            </button>
          </div>
          <p className="text-[12px] text-muted-foreground">
            Create a personal access token at{" "}
            <a className="underline" href="https://supabase.com/dashboard/account/tokens" target="_blank" rel="noreferrer">
              supabase.com/dashboard/account/tokens
            </a>{" "}
            and paste it here. It's stored encrypted and never shown again.
          </p>
        </>
      )}
    </section>
  );
}

/** Where OpenRouter sends the user back after they approve a key. */
export function OpenRouterCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return; // the code is single-use; StrictMode would otherwise run this twice
    started.current = true;
    const code = params.get("code");
    const verifier = takeOpenRouterVerifier();
    if (!code || !verifier) {
      setError("This sign-in link has expired. Start again from Connect apps.");
      return;
    }
    api
      .exchangeOpenrouter(code, verifier)
      .then(async () => {
        actions.setMe(await api.me());
        toast("OpenRouter connected");
        navigate("/app/connect", { replace: true });
      })
      .catch((e) => setError((e as Error).message));
  }, []);
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      {error ? (
        <Empty icon={<Sparkles size={22} />} title="Couldn't connect OpenRouter">
          <p className="mb-4 text-[13px] text-muted-foreground">{error}</p>
          <button className="btn btn-primary h-10" onClick={() => navigate("/app/connect", { replace: true })}>Back to Connect apps</button>
        </Empty>
      ) : (
        <Thinking label="Connecting OpenRouter" />
      )}
    </div>
  );
}

export function ConnectPage() {
  const [info, setInfo] = useState<{ telegram: ConnectorInfo; slack: ConnectorInfo } | null>(null);
  const [tgToken, setTgToken] = useState("");
  const [tgLink, setTgLink] = useState("");
  const [slack, setSlack] = useState({ botToken: "", signingSecret: "" });
  const [busy, setBusy] = useState("");
  const load = () => api.connectors().then(setInfo);
  useEffect(() => {
    load();
  }, []);
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
      await load();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="flex h-full flex-1 flex-col">
      <PageHeader title="Connect apps" sub="Model access, code and deploys, and the places you talk to your bots" icon={<KeyRound size={21} strokeWidth={2.2} />} />
      <Page>
        <div className="space-y-5">
          <OpenRouterCard />
          <GoogleCard />
          <SupabaseCard />
          <CodeAndDeployCards />
          <section className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] space-y-4 p-5">
            <div className="flex items-center gap-3">
              <span className="avatar-shape flex h-11 w-11 items-center justify-center bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.45)]"><Send size={20} strokeWidth={2.3} /></span>
              <div className="flex-1">
                <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Telegram</h2>
                <p className="text-[12.5px] text-muted-foreground">{info?.telegram.configured ? `Connected as @${info.telegram.username}` : "Chat with any bot from Telegram. Approvals arrive as buttons."}</p>
              </div>
              {info?.telegram.configured && <span className="chip text-success"><Check size={12} /> connected</span>}
            </div>
            {!info?.telegram.configured ? (
              <>
                <ol className="list-decimal space-y-1 pl-5 text-[13px] text-foreground-2">
                  <li>Message <span className="font-mono">@BotFather</span> on Telegram and send <span className="font-mono">/newbot</span>.</li>
                  <li>Paste the token it gives you below.</li>
                  <li>Open the link shipwith gives you to link your chat.</li>
                </ol>
                <div className="flex gap-2">
                  <input className="input font-mono text-[12.5px]" placeholder="123456789:AA…" value={tgToken} onChange={(e) => setTgToken(e.target.value)} />
                  <button className="btn btn-primary h-10" disabled={!tgToken || busy === "tg"} onClick={() => run("tg", async () => { const r = await api.setupTelegram(tgToken.trim()); setTgLink(r.linkUrl); setTgToken(""); })}>Connect</button>
                </div>
              </>
            ) : (
              <>
                {tgLink ? (
                  <a className="btn btn-accent w-full" href={tgLink} target="_blank" rel="noreferrer">Open Telegram to link this chat →</a>
                ) : (
                  <button className="btn btn-outline w-full" onClick={() => run("tglink", async () => setTgLink((await api.telegramLink()).linkUrl))}>Link another chat</button>
                )}
                <Links info={info.telegram} kind="telegram" onChange={load} />
                <p className="text-[12px] text-muted-foreground">In Telegram: just type to talk · <span className="font-mono">/bots</span> · <span className="font-mono">/use &lt;handle&gt;</span> · <span className="font-mono">/routines</span></p>
                <button className="btn btn-ghost h-8 text-[12.5px] text-destructive" onClick={() => run("tgdel", async () => { await api.removeConnector("telegram"); setTgLink(""); })}>Disconnect Telegram</button>
              </>
            )}
          </section>

          <section className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] space-y-4 p-5">
            <div className="flex items-center gap-3">
              <span className="avatar-shape flex h-11 w-11 items-center justify-center bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.35)]"><SlackIcon size={20} /></span>
              <div className="flex-1">
                <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Slack</h2>
                <p className="text-[12.5px] text-muted-foreground">{info?.slack.configured ? `Connected to ${info.slack.team}` : "Team bots in your workspace. Mention them in a channel or DM them."}</p>
              </div>
              {info?.slack.configured && <span className="chip text-success"><Check size={12} /> connected</span>}
            </div>
            {info && (
              <div className="space-y-3">
                <ol className="list-decimal space-y-1 pl-5 text-[13px] text-foreground-2">
                  <li>Create a Slack app (api.slack.com/apps) with bot scopes <span className="font-mono">app_mentions:read chat:write im:history im:read</span>.</li>
                  <li>Enable Event Subscriptions with the Request URL below; subscribe to <span className="font-mono">app_mention</span> and <span className="font-mono">message.im</span>.</li>
                  <li>Enable Interactivity with the second URL (for approval buttons), then install the app.</li>
                </ol>
                <CopyField label="Events request URL" value={info.slack.webhookUrl} />
                <CopyField label="Interactivity URL" value={info.slack.interactivityUrl ?? ""} />
              </div>
            )}
            {!info?.slack.configured ? (
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input className="input font-mono text-[12.5px]" placeholder="xoxb-…" value={slack.botToken} onChange={(e) => setSlack({ ...slack, botToken: e.target.value })} />
                <input className="input font-mono text-[12.5px]" placeholder="Signing secret" value={slack.signingSecret} onChange={(e) => setSlack({ ...slack, signingSecret: e.target.value })} />
                <button className="btn btn-primary h-10" disabled={!slack.botToken || !slack.signingSecret || busy === "slack"} onClick={() => run("slack", async () => { await api.setupSlack(slack.botToken.trim(), slack.signingSecret.trim()); setSlack({ botToken: "", signingSecret: "" }); })}>Connect</button>
              </div>
            ) : (
              <>
                <Links info={info.slack} kind="slack" onChange={load} />
                <p className="text-[12px] text-muted-foreground">In a channel: <span className="font-mono">@shipwith use &lt;handle&gt;</span> binds a bot to that channel.</p>
                <button className="btn btn-ghost h-8 text-[12.5px] text-destructive" onClick={() => run("sldel", () => api.removeConnector("slack") as Promise<any>)}>Disconnect Slack</button>
              </>
            )}
          </section>

          <section className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] space-y-3 p-5">
            <div className="flex items-center gap-3">
              <span className="avatar-shape flex h-11 w-11 items-center justify-center bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.3)]"><Terminal size={20} strokeWidth={2.3} /></span>
              <div>
                <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Terminal</h2>
                <p className="text-[12.5px] text-muted-foreground">The shipwith CLI: an interactive TUI plus scriptable commands.</p>
              </div>
            </div>
            <pre className="rounded-[14px] bg-muted p-3 font-mono text-[12.5px]">{`npm i -g shipwith\nshipwith login${location.origin === "https://app.shipwith.si" ? "" : ` --server ${location.origin}`}\nshipwith         # interactive\nshipwith send primary "what's on today?"`}</pre>
          </section>
        </div>
      </Page>
    </div>
  );
}

// ---------------------------------------------------------------- settings

const PROVIDER_NAME = { google: "Google", apple: "Apple" } as const;
const LINK_ERRORS: Record<string, string> = {
  denied: "Cancelled.",
  expired: "That took too long or was started in another browser. Try again.",
  unverified_email: "Verify your email with that provider first.",
  no_email: "That provider didn't share an email address.",
  failed: "Couldn't connect it. Try again.",
};

/**
 * Sign-in methods: connect Google / Apple to the account you're signed in to. This is how a
 * Hide My Email Apple ID (which can't match your email) reaches an existing account.
 */
function SignInMethodsCard() {
  const [data, setData] = useState<SignInMethods | null>(null);
  const [conflict, setConflict] = useState<{ provider: "google" | "apple"; other: string; movable: boolean } | null>(null);
  const [busy, setBusy] = useState("");
  const load = () => api.identities().then(setData, () => {});

  useEffect(() => {
    load();
    // Back from the provider: /app/settings#provider=apple&linked=1 (or moved=1, or error=…).
    const h = new URLSearchParams(location.hash.slice(1));
    const p = h.get("provider") as "google" | "apple" | null;
    if (!p && !h.get("error")) return;
    history.replaceState(null, "", location.pathname + location.search);
    const name = p ? PROVIDER_NAME[p] : "That sign-in";
    if (h.get("linked")) toast(`${name} connected`, "ok");
    else if (h.get("moved")) toast(`${name} moved to this account`, "ok");
    else if (h.get("error") === "already_linked" && p) setConflict({ provider: p, other: h.get("other") ?? "another account", movable: h.get("movable") === "1" });
    else toast(LINK_ERRORS[h.get("error") ?? ""] ?? LINK_ERRORS.failed, "err");
  }, []);

  const connect = async (p: "google" | "apple", move = false) => {
    setBusy(p);
    try {
      location.href = (await api.linkProvider(p, move)).url;
    } catch (e) {
      toast((e as Error).message, "err");
      setBusy("");
    }
  };
  const disconnect = async (p: string, subject: string) => {
    setBusy(subject);
    try {
      await api.unlinkProvider(p, subject);
      await load();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy("");
    }
  };

  if (!data) return null;
  const lastOne = !data.password && data.identities.length <= 1;
  const offered = (["apple", "google"] as const).filter((p) => data.providers[p]);
  return (
    <section className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] space-y-4 p-5">
      <div>
        <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Sign-in methods</h2>
        <p className="text-[12.5px] text-muted-foreground">Every method here opens this account. Connect Apple to use it with Hide My Email.</p>
      </div>
      <div className="grouped divide-y divide-[var(--border)] bg-muted shadow-[inset_0_0_0_1px_var(--border)]">
        <div className="flex items-center gap-3 px-4 py-3 text-[13.5px]">
          <KeyRound size={17} className="text-muted-foreground" />
          <span className="flex-1">Email and password</span>
          <span className="text-[12.5px] text-muted-foreground">{data.password ? "Set" : "Not set"}</span>
        </div>
        {data.identities.map((i) => (
          <div key={`${i.provider}:${i.subject}`} className="flex items-center gap-3 px-4 py-3 text-[13.5px]">
            {i.provider === "apple" ? <AppleLogo size={17} className="-mt-[2px]" /> : <GoogleLogo size={16} />}
            <span className="min-w-0 flex-1 truncate">
              {PROVIDER_NAME[i.provider]} <span className="text-muted-foreground">· {i.email}</span>
            </span>
            <button className="btn btn-ghost h-8 text-[12.5px] text-destructive" disabled={lastOne || busy === i.subject} title={lastOne ? "This is the only way into this account" : undefined} onClick={() => disconnect(i.provider, i.subject)}>
              Disconnect
            </button>
          </div>
        ))}
      </div>
      {conflict && (
        <div className="rounded-[14px] bg-muted p-4 text-[13px] shadow-[inset_0_0_0_1px_var(--border)]">
          {conflict.movable ? (
            <>
              <p>
                That {PROVIDER_NAME[conflict.provider]} account already signs in to another shipwith account (<span className="font-medium">{conflict.other}</span>), and it's that account's only way in. Move it here? You won't be able to open the other account afterwards.
              </p>
              <div className="mt-3 flex gap-2">
                <button className="btn btn-primary h-9" disabled={!!busy} onClick={() => connect(conflict.provider, true)}>Move it here</button>
                <button className="btn btn-ghost h-9" onClick={() => setConflict(null)}>Cancel</button>
              </div>
            </>
          ) : (
            <p>
              That {PROVIDER_NAME[conflict.provider]} account is connected to another shipwith account (<span className="font-medium">{conflict.other}</span>). Sign in there and disconnect it first.
            </p>
          )}
        </div>
      )}
      {offered.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {offered.map((p) => (
            <button key={p} className={`btn h-10 ${p === "apple" ? "btn-primary" : "btn-outline"}`} disabled={!!busy} onClick={() => connect(p)}>
              {p === "apple" ? <AppleLogo size={16} className="-mt-[2px]" /> : <GoogleLogo size={15} />}
              Connect {PROVIDER_NAME[p]}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function SettingsPage() {
  const me = useStore((s) => s.me);
  const [tz, setTz] = useState(me?.settings.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [qh, setQh] = useState({ on: !!me?.settings.quietHours, start: me?.settings.quietHours?.start ?? 22, end: me?.settings.quietHours?.end ?? 7 });
  const [token, setToken] = useState("");
  const save = async () => {
    const settings = await api.updateSettings({ timezone: tz, quietHours: qh.on ? { start: qh.start, end: qh.end } : null });
    if (me) actions.setMe({ ...me, settings });
    toast("Settings saved", "ok");
  };
  return (
    <div className="flex h-full flex-1 flex-col">
      <PageHeader title="Settings" sub={me?.email} icon={<KeyRound size={21} strokeWidth={2.2} />} />
      <Page>
        <div className="space-y-5">
          <SignInMethodsCard />
          <section className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] space-y-4 p-5">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Notifications</h2>
            <Field label="Timezone"><input className="input" value={tz} onChange={(e) => setTz(e.target.value)} /></Field>
            <label className="flex items-center gap-2 text-[13.5px]">
              <input type="checkbox" checked={qh.on} onChange={() => setQh({ ...qh, on: !qh.on })} /> Quiet hours: hold proactive Telegram/Slack messages (urgent ones still come through)
            </label>
            {qh.on && (
              <div className="flex items-center gap-2 text-[13px]">
                from <input type="number" min={0} max={23} className="input w-20" value={qh.start} onChange={(e) => setQh({ ...qh, start: Number(e.target.value) })} />
                to <input type="number" min={0} max={23} className="input w-20" value={qh.end} onChange={(e) => setQh({ ...qh, end: Number(e.target.value) })} />
              </div>
            )}
            <button className="btn btn-primary" onClick={save}>Save</button>
          </section>
          <section className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] space-y-3 p-5">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">API tokens</h2>
            <p className="text-[13px] text-muted-foreground">For scripts and integrations: <span className="font-mono">Authorization: Bearer drk_…</span></p>
            {token ? <CopyField label="New token (shown once)" value={token} /> : <button className="btn btn-outline" onClick={async () => setToken((await api.createToken("settings")).token)}>Create token</button>}
          </section>
        </div>
      </Page>
    </div>
  );
}

// ---------------------------------------------------------------- CLI login approval

export function CliApprovePage() {
  const [params] = useSearchParams();
  const [code, setCode] = useState(params.get("code") ?? "");
  const [done, setDone] = useState(false);
  const me = useStore((s) => s.me);
  const valid = useMemo(() => /^[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(code.trim()), [code]);
  return (
    <div className="flex h-full flex-1 items-center justify-center p-6">
      <div className="squircle rounded-[var(--radius-xl)] bg-card shadow-[0_0_0_0.5px_var(--border),0_10px_30px_-18px_rgb(0_0_0/0.25)] w-full max-w-sm p-6 text-center">
        <Terminal className="mx-auto text-primary" />
        <h1 className="mt-3 text-lg font-semibold">Sign in the shipwith CLI</h1>
        {done ? (
          <p className="mt-2 text-sm text-muted-foreground">Done. Your terminal is signed in as {me?.email}. You can close this tab.</p>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted-foreground">Confirm the code shown in your terminal.</p>
            <input className="input mt-4 text-center font-mono text-lg tracking-widest uppercase" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-1234" />
            <button className="btn btn-primary mt-3 w-full" disabled={!valid} onClick={async () => { try { await api.approveCli(code.trim()); setDone(true); } catch (e) { toast((e as Error).message, "err"); } }}>Approve</button>
          </>
        )}
      </div>
    </div>
  );
}
