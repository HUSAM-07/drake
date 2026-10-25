import { Bell, ChevronDown, ChevronRight, ChevronsUpDown, Cpu, EyeOff, Hash, Keyboard, LifeBuoy, LogOut, Monitor, Moon, Palette, Plus, Search, Settings, Sparkles, Storefront, Sun, User, Users, X } from "@/components/icons";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CharacterAvatar } from "./avatar/CharacterAvatar";
import { Modal } from "./controls";
import { NotificationBell } from "./NotificationCenter";
import type { BotSummary, Project } from "@shipwith/core";
import { api } from "../lib/api";
import { actions, toast, useStore } from "../lib/store";
import { morphSpring } from "../lib/motion";
import { useTheme, type ThemePref } from "../lib/theme";
import { Avatar, Logo, timeAgo } from "./ui";


const rowClass = (active: boolean) => `group relative isolate flex items-center gap-2.5 rounded-lg px-2 py-[7px] transition-colors duration-200 ${active ? "" : "hover:bg-muted"}`;

/** The selection is one drop of glass that flows from row to row (shared layout). */
function Selection({ active }: { active: boolean }) {
  return active ? (
    <motion.span
      layoutId="sidebar-selection"
      transition={morphSpring}
      className="absolute inset-0 -z-[1] rounded-lg bg-accent"
    />
  ) : null;
}

/** Agents drag onto a project row (or the Bots label) to move there. */
const BOT_MIME = "application/x-shipwith-bot";

async function moveBot(e: DragEvent, projectId: string | null) {
  const id = e.dataTransfer.getData(BOT_MIME);
  if (!id) return;
  e.preventDefault();
  try {
    actions.upsertBot(await api.updateBot(id, { projectId }));
  } catch (err) {
    toast((err as Error).message, "err");
  }
}

function useDropZone(projectId: string | null) {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(BOT_MIME)) return;
        e.preventDefault();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        setOver(false);
        moveBot(e, projectId);
      },
    },
  };
}

function readCollapsed(): string[] {
  try {
    return JSON.parse(localStorage.getItem("shipwith.collapsedProjects") ?? "[]");
  } catch {
    return [];
  }
}

function ProjectGroup({ project, bots, onNavigate }: { project: Project; bots: BotSummary[]; onNavigate?: () => void }) {
  const [open, setOpen] = useState(() => !readCollapsed().includes(project.id));
  const drop = useDropZone(project.id);
  const working = bots.filter((b) => b.status === "working").length;
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      const rest = readCollapsed().filter((id) => id !== project.id);
      localStorage.setItem("shipwith.collapsedProjects", JSON.stringify(next ? rest : [...rest, project.id]));
    } catch {
      // storage unavailable
    }
  };
  return (
    <div {...drop.props} className={`rounded-2xl transition-shadow ${drop.over ? "ring-[1.5px] ring-foreground" : ""}`}>
      <NavLink to={`/app/project/${project.id}`} onClick={onNavigate} className={({ isActive }) => rowClass(isActive)}>
        {({ isActive }) => (
          <>
            <Selection active={isActive} />
            <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg bg-muted text-[17px] inset-ring inset-ring-border">{project.emoji}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium tracking-[-0.02em]">{project.name}</span>
              <span className="block truncate text-[13px] text-muted-foreground">
                {bots.length === 0 ? "No agents yet" : working ? `${working} working · ${bots.length} agent${bots.length > 1 ? "s" : ""}` : `${bots.length} agent${bots.length > 1 ? "s" : ""}`}
              </span>
            </span>
            {bots.length > 0 && (
              <button
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  toggle();
                }}
                aria-label={open ? `Collapse ${project.name}` : `Expand ${project.name}`}
                aria-expanded={open}
              >
                <ChevronRight size={15} className={`transition-transform duration-200 ${open ? "rotate-90" : ""}`} />
              </button>
            )}
          </>
        )}
      </NavLink>
      {open && bots.length > 0 && (
        <div className="ml-[18px] border-l border-border pl-1.5">
          {bots.map((b) => (
            <BotRow key={b.id} bot={b} onNavigate={onNavigate} />
          ))}
        </div>
      )}
    </div>
  );
}

function BotRow({ bot, onNavigate }: { bot: BotSummary; onNavigate?: () => void }) {
  const activity = useStore((s) => s.activity[bot.id]);
  const sub =
    bot.status === "working"
      ? activity?.detail
        ? `Using ${activity.detail}…`
        : "Working…"
      : bot.status === "waiting"
        ? "Waiting for you"
        : bot.lastMessage?.text?.replace(/\s+/g, " ") || `@${bot.handle}`;
  return (
    <NavLink
      to={`/app/bot/${bot.id}`}
      onClick={onNavigate}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(BOT_MIME, bot.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className={({ isActive }) => rowClass(isActive)}
    >
      {({ isActive }) => (
        <>
      <Selection active={isActive} />
      <Avatar bot={bot} size={34} status={bot.status} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-1.5">
          <span className={`truncate text-[15px] tracking-[-0.02em] ${bot.unread ? "font-semibold" : "font-medium"}`}>{bot.name}</span>
          {bot.lastMessage && <span className="ml-auto shrink-0 text-[12px] text-muted-foreground">{timeAgo(bot.lastMessage.at)}</span>}
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`truncate text-[13px] ${bot.status === "working" || bot.status === "waiting" ? "text-foreground-2" : "text-muted-foreground"}`}>{sub}</span>
          {bot.attention > 0 ? (
            <span className="orb-pulse ml-auto flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground">{bot.attention}</span>
          ) : bot.unread > 0 ? (
            <span className="ml-auto flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-secondary px-1 text-[11px] font-semibold text-foreground inset-ring inset-ring-strong" aria-label={`${bot.unread} unread`}>
              {bot.unread}
            </span>
          ) : null}
        </span>
      </span>
        </>
      )}
    </NavLink>
  );
}

function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mt-4 mb-1 flex items-center justify-between px-2.5 text-[12px] font-semibold tracking-[-0.005em] text-muted-foreground first:mt-1">
      <span>{children}</span>
      {action}
    </div>
  );
}

/** Matches a search box value against a bot (name, handle, label, last message). */
function botMatches(b: BotSummary, q: string): boolean {
  return !q || `${b.name} ${b.handle} ${b.label ?? ""} ${b.lastMessage?.text ?? ""}`.toLowerCase().includes(q);
}

export function Sidebar({ onNewGroup, onNewProject, onLogout, onNavigate }: { onNewGroup: () => void; onNewProject: () => void; onLogout: () => void; onNavigate?: () => void }) {
  const bots = useStore((s) => s.bots);
  const projects = useStore((s) => s.projects);
  const looseDrop = useDropZone(null);
  const groups = useStore((s) => s.groups);
  const me = useStore((s) => s.me);
  const connected = useStore((s) => s.connected);
  const [showHidden, setShowHidden] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [help, setHelp] = useState(false);
  const [creating, setCreating] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const { pref, setPref } = useTheme();
  const navigate = useNavigate();
  const q = query.trim().toLowerCase();

  useEffect(() => {
    if (searching) searchRef.current?.focus();
  }, [searching]);
  const closeSearch = () => {
    setSearching(false);
    setQuery("");
  };

  const { pinned, byProject, loose, hidden } = useMemo(() => {
    const list = Object.values(bots)
      .filter((b) => botMatches(b, q))
      .sort((a, b) => (b.lastMessage?.at ?? b.createdAt) - (a.lastMessage?.at ?? a.createdAt));
    const visible = list.filter((b) => !b.hidden);
    const known = new Set(projects.map((p) => p.id));
    const groups = new Map<string, BotSummary[]>(projects.map((p) => [p.id, []]));
    for (const b of visible) if (!b.pinned && b.projectId && known.has(b.projectId)) groups.get(b.projectId)!.push(b);
    return {
      pinned: visible.filter((b) => b.pinned),
      byProject: groups,
      loose: visible.filter((b) => !b.pinned && !(b.projectId && known.has(b.projectId))),
      hidden: list.filter((b) => b.hidden),
    };
  }, [bots, projects, q]);
  const shownProjects = q ? projects.filter((p) => p.name.toLowerCase().includes(q) || (byProject.get(p.id)?.length ?? 0) > 0) : projects;
  const shownGroups = q ? groups.filter((g) => g.name.toLowerCase().includes(q) || g.botIds.some((id) => bots[id] && botMatches(bots[id], q))) : groups;
  const nothing = q && !pinned.length && !loose.length && !shownProjects.length && !shownGroups.length && !hidden.length;

  const settings = (section: string) => {
    onNavigate?.();
    navigate(`/app/settings/${section}`, { state: { fromApp: true } });
  };

  /** "Create a new bot": a teammate with a fresh character, straight into its editor. */
  const createBot = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const taken = new Set(Object.values(bots).map((b) => b.name));
      let name = "New teammate";
      for (let i = 2; taken.has(name); i++) name = `New teammate ${i}`;
      const bot = await api.createBot({ name });
      actions.upsertBot(bot);
      onNavigate?.();
      navigate(`/app/bot/${bot.id}`, { state: { edit: true } });
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setCreating(false);
    }
  };

  const pill = "flex h-9 flex-1 items-center justify-center rounded-full bg-muted text-foreground-2 transition-colors hover:bg-secondary hover:text-foreground";

  return (
    <aside className="glass flex h-full w-full flex-col overflow-hidden rounded-2xl md:rounded-none md:border-0 md:border-r md:border-border md:bg-card md:shadow-none">
      <div className="relative flex items-center gap-2.5 px-4 pt-4 pb-2.5">
        <Logo size={26} />
        <span className="text-[17px] font-semibold tracking-[-0.03em]">shipwith</span>
        <span className={`ml-0.5 h-1.5 w-1.5 rounded-full ${connected ? "bg-success" : "bg-tertiary"}`} title={connected ? "Live" : "Reconnecting…"} />
      </div>

      <div className="relative px-3 pb-2">
        {searching ? (
          <label className="flex h-9 items-center gap-2 rounded-full bg-muted px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
            <Search size={15} />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && closeSearch()}
              placeholder="Search conversations…"
              aria-label="Search conversations"
              className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-foreground outline-none placeholder:text-muted-foreground"
            />
            <button type="button" onClick={closeSearch} aria-label="Close search" className="rounded-full p-1 hover:bg-secondary hover:text-foreground">
              <X size={13} />
            </button>
          </label>
        ) : (
          <div className="flex gap-1.5">
            <button type="button" className={pill} onClick={() => setSearching(true)} aria-label="Search conversations" title="Search (⌘K for everything)">
              <Search size={17} />
            </button>
            <button type="button" className={pill} onClick={() => settings("marketplace")} aria-label="Marketplace" title="Marketplace">
              <Storefront size={17} />
            </button>
            <NotificationBell className="h-9 flex-1 bg-muted text-foreground-2 hover:bg-secondary" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="flex h-9 flex-1 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary-hover data-[state=open]:bg-primary-hover" aria-label="New">
                  <Plus size={17} weight="bold" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={8} className="w-[290px] rounded-2xl p-1.5">
                <NewItem onSelect={createBot} title="Create a new bot" sub="Customize a new teammate." art={<CharacterAvatar shape="diamond" face={0} color="violet" size={30} />} />
                <NewItem
                  onSelect={onNewGroup}
                  title="Chat with your agents"
                  sub="Bring your agents into one chat."
                  art={
                    <span className="relative block h-[30px] w-[30px]">
                      <CharacterAvatar shape="pocket" face={2} color="teal" size={20} className="absolute top-0 left-0" />
                      <CharacterAvatar shape="cloud" face={1} color="orange" size={20} className="absolute right-0 bottom-0" />
                    </span>
                  }
                />
                <NewItem onSelect={onNewProject} title="New project" sub="A task board for a team of agents." art={<span className="flex h-[30px] w-[30px] items-center justify-center rounded-lg bg-muted text-muted-foreground"><Plus size={15} /></span>} />
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      <div className="relative flex-1 overflow-y-auto px-2 pb-2">
        {nothing && <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">No conversations match "{query}".</p>}
        {pinned.length > 0 && (
          <>
            <SectionLabel>Pinned</SectionLabel>
            {pinned.map((b) => (
              <BotRow key={b.id} bot={b} onNavigate={onNavigate} />
            ))}
          </>
        )}
        {(!q || loose.length > 0) && (
          <div {...looseDrop.props} className={`rounded-2xl transition-shadow ${looseDrop.over ? "ring-[1.5px] ring-foreground" : ""}`}>
            <SectionLabel action={<button className="text-muted-foreground transition-colors hover:text-foreground" onClick={createBot} aria-label="New bot"><Plus size={16} strokeWidth={2.4} /></button>}>Agents</SectionLabel>
            {loose.map((b) => (
              <BotRow key={b.id} bot={b} onNavigate={onNavigate} />
            ))}
          </div>
        )}

        {(!q || shownProjects.length > 0) && (
          <SectionLabel action={<button className="text-muted-foreground transition-colors hover:text-foreground" onClick={onNewProject} aria-label="New project"><Plus size={16} strokeWidth={2.4} /></button>}>Projects</SectionLabel>
        )}
        {!q && projects.length === 0 && (
          <button onClick={onNewProject} className={`${rowClass(false)} w-full text-left text-[14px] text-muted-foreground`}>
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-dashed border-strong"><Plus size={16} /></span>
            Group agents with a task board
          </button>
        )}
        {shownProjects.map((p) => (
          <ProjectGroup key={p.id} project={p} bots={byProject.get(p.id) ?? []} onNavigate={onNavigate} />
        ))}

        {(!q || shownGroups.length > 0) && (
          <SectionLabel action={<button className="text-muted-foreground transition-colors hover:text-foreground" onClick={onNewGroup} aria-label="New group chat"><Plus size={16} strokeWidth={2.4} /></button>}>Group chats</SectionLabel>
        )}
        {!q && groups.length === 0 && (
          <button onClick={onNewGroup} className={`${rowClass(false)} w-full text-left text-[14px] text-muted-foreground`}>
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-dashed border-strong"><Users size={16} /></span>
            Put 2–6 agents in one chat
          </button>
        )}
        {shownGroups.map((g) => (
          <NavLink key={g.id} to={`/app/group/${g.id}`} onClick={onNavigate} className={({ isActive }) => rowClass(isActive)}>
            {({ isActive }) => (
              <>
                <Selection active={isActive} />
                <span className="relative h-[34px] w-[34px] shrink-0">
                  {g.botIds.slice(0, 2).map((id, i) => bots[id] && (
                    <span key={id} className={`absolute ${i ? "right-0 bottom-0" : "top-0 left-0"}`}>
                      <Avatar bot={bots[id]} size={22} />
                    </span>
                  ))}
                  {!g.botIds.some((id) => bots[id]) && <Hash size={17} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium tracking-[-0.02em]">{g.name}</span>
                  <span className="block truncate text-[13px] text-muted-foreground">{g.botIds.length} agents</span>
                </span>
              </>
            )}
          </NavLink>
        ))}

        {hidden.length > 0 && (
          <>
            <button className="mt-4 flex w-full items-center gap-1.5 px-2.5 py-1 text-[12px] font-semibold text-muted-foreground hover:text-foreground" onClick={() => setShowHidden((v) => !v)}>
              <EyeOff size={13} /> Hidden ({hidden.length}) <ChevronDown size={13} className={`transition-transform ${showHidden || q ? "rotate-180" : ""}`} />
            </button>
            {(showHidden || q) && hidden.map((b) => <BotRow key={b.id} bot={b} onNavigate={onNavigate} />)}
          </>
        )}
      </div>

      <div className="relative border-t border-border p-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex w-full min-w-0 items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-accent data-[state=open]:bg-accent">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-[13px] font-semibold text-primary-foreground uppercase">{(me?.name || me?.email || "?").slice(0, 1)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium tracking-[-0.02em]">{me?.name || "You"}</span>
                <span className="block truncate text-[12px] text-muted-foreground">{me?.email}</span>
              </span>
              <ChevronsUpDown size={15} className="shrink-0 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-[240px] rounded-2xl p-1.5">
            <DropdownMenuLabel className="truncate text-[12px] font-normal text-muted-foreground">{me?.email}</DropdownMenuLabel>
            <MenuItem icon={User} onSelect={() => settings("profile")}>Profile</MenuItem>
            <MenuItem icon={Bell} onSelect={() => { onNavigate?.(); navigate("/app/inbox"); }}>Notifications</MenuItem>
            <MenuItem icon={Storefront} onSelect={() => settings("marketplace")}>Connect apps</MenuItem>
            <DropdownMenuSeparator />
            <MenuItem icon={Cpu} onSelect={() => { onNavigate?.(); navigate("/app/computer"); }}>Computer</MenuItem>
            <MenuItem icon={Sparkles} onSelect={() => { onNavigate?.(); navigate("/app/skills"); }}>Skills & Memory</MenuItem>
            <MenuItem icon={Settings} onSelect={() => settings("general")}>Settings</MenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="gap-2.5 rounded-lg py-2 text-[14px]">
                <Palette size={16} /> Appearance
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="rounded-xl p-1">
                <DropdownMenuRadioGroup value={pref} onValueChange={(v) => setPref(v as ThemePref)}>
                  <DropdownMenuRadioItem value="system" className="gap-2 rounded-lg text-[14px]"><Monitor size={15} /> System</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="light" className="gap-2 rounded-lg text-[14px]"><Sun size={15} /> Light</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="dark" className="gap-2 rounded-lg text-[14px]"><Moon size={15} /> Dark</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <MenuItem icon={LifeBuoy} onSelect={() => setHelp(true)}>Help</MenuItem>
            <DropdownMenuSeparator />
            <MenuItem icon={LogOut} onSelect={onLogout}>Sign out</MenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <HelpDialog open={help} onClose={() => setHelp(false)} />
    </aside>
  );
}

function NewItem({ title, sub, art, onSelect }: { title: string; sub: string; art: ReactNode; onSelect: () => void }) {
  return (
    <DropdownMenuItem onSelect={onSelect} className="items-start gap-3 rounded-xl px-2.5 py-2.5">
      <span className="mt-0.5 shrink-0">{art}</span>
      <span className="min-w-0">
        <span className="block text-[14px] font-medium text-foreground">{title}</span>
        <span className="block text-[12.5px] text-muted-foreground">{sub}</span>
      </span>
    </DropdownMenuItem>
  );
}

function MenuItem({ icon: Icon, children, onSelect }: { icon: typeof User; children: ReactNode; onSelect: () => void }) {
  return (
    <DropdownMenuItem onSelect={onSelect} className="gap-2.5 rounded-lg py-2 text-[14px]">
      <Icon size={16} />
      {children}
    </DropdownMenuItem>
  );
}

const SHORTCUTS: [string, string][] = [
  ["⌘ K", "Search everything and jump"],
  ["Enter", "Send a message"],
  ["Shift Enter", "New line"],
  ["@", "Mention a connected app (or an agent in a group chat)"],
  ["/", "Commands: /trace, /context"],
  ["Esc", "Close a menu or search"],
];

function HelpDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="A little help" width={480}>
      <div className="space-y-5">
        <div>
          <h3 className="mb-2 flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
            <Keyboard size={15} /> Shortcuts
          </h3>
          <div className="divide-y divide-border rounded-2xl bg-card">
            {SHORTCUTS.map(([k, what]) => (
              <div key={k} className="flex items-center justify-between gap-4 px-4 py-2.5 text-[13.5px]">
                <span className="text-foreground-2">{what}</span>
                <span className="kbd shrink-0">{k}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-2 text-[13.5px] text-foreground-2">
          <p>Agents work in the background: anything that needs you, or that they finish while you're away, lands in the bell.</p>
          <p>Each agent's editor (click its name above the chat) sets its look, language, voice, model and how much it may do without asking.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="btn btn-outline h-9" href="/brand" target="_blank" rel="noreferrer">Design guide</a>
          <a className="btn btn-ghost h-9" href="/privacy" target="_blank" rel="noreferrer">Privacy</a>
          <a className="btn btn-ghost h-9" href="/terms" target="_blank" rel="noreferrer">Terms</a>
        </div>
      </div>
    </Modal>
  );
}
