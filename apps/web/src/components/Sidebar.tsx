import { Blocks, ChevronDown, Command, Cpu, EyeOff, Hash, Inbox, LogOut, Moon, Plus, Search, Settings, Sparkles, Sun, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import type { BotSummary } from "@drake/core";
import { useStore } from "../lib/store";
import { Avatar, Logo, timeAgo } from "./ui";

export function useTheme(): [string, () => void] {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("drake.theme") ?? "system";
    } catch {
      return "system";
    }
  });
  const toggle = () => {
    const isDark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    const next = isDark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("drake.theme", next);
    } catch {
      // ignore
    }
    setTheme(next);
  };
  return [theme, toggle];
}

function BotRow({ bot, onNavigate }: { bot: BotSummary; onNavigate?: () => void }) {
  const activity = useStore((s) => s.activity[bot.id]);
  return (
    <NavLink
      to={`/app/bot/${bot.id}`}
      onClick={onNavigate}
      className={({ isActive }) =>
        `group flex items-center gap-2.5 rounded-[10px] px-2 py-1.5 transition-colors ${isActive ? "bg-surface-3 text-text" : "text-text-2 hover:bg-surface-2 hover:text-text"}`
      }
    >
      <Avatar emoji={bot.emoji} color={bot.color} size={26} status={bot.status} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={`truncate text-[13.5px] ${bot.unread ? "font-semibold text-text" : "font-medium"}`}>{bot.name}</span>
        </span>
        <span className="block truncate text-[11.5px] text-muted">
          {bot.status === "working" ? (activity?.detail ? `Using ${activity.detail}…` : "Working…") : bot.status === "waiting" ? "Waiting for you" : bot.lastMessage?.text?.replace(/\s+/g, " ") || `@${bot.handle}`}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {bot.lastMessage && <span className="text-[10.5px] text-muted">{timeAgo(bot.lastMessage.at)}</span>}
        {bot.attention > 0 ? (
          <span className="rounded-full bg-warn px-1.5 text-[10px] leading-4 font-semibold text-black">{bot.attention}</span>
        ) : bot.unread > 0 ? (
          <span className="h-2 w-2 rounded-full bg-accent" aria-label={`${bot.unread} unread`} />
        ) : null}
      </span>
    </NavLink>
  );
}

export function Sidebar({ onNew, onNewGroup, onSearch, onLogout, onNavigate }: { onNew: () => void; onNewGroup: () => void; onSearch: () => void; onLogout: () => void; onNavigate?: () => void }) {
  const bots = useStore((s) => s.bots);
  const groups = useStore((s) => s.groups);
  const approvals = useStore((s) => s.approvals.length);
  const me = useStore((s) => s.me);
  const connected = useStore((s) => s.connected);
  const [showHidden, setShowHidden] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const navigate = useNavigate();

  const { pinned, sections, unsectioned, hidden } = useMemo(() => {
    const list = Object.values(bots).sort((a, b) => (b.lastMessage?.at ?? b.createdAt) - (a.lastMessage?.at ?? a.createdAt));
    const visible = list.filter((b) => !b.hidden);
    const secs = new Map<string, BotSummary[]>();
    for (const b of visible.filter((b) => !b.pinned && b.section)) secs.set(b.section!, [...(secs.get(b.section!) ?? []), b]);
    return {
      pinned: visible.filter((b) => b.pinned),
      sections: [...secs.entries()].sort((a, b) => a[0].localeCompare(b[0])),
      unsectioned: visible.filter((b) => !b.pinned && !b.section),
      hidden: list.filter((b) => b.hidden),
    };
  }, [bots]);

  const nav = (to: string, icon: React.ReactNode, label: string, badge?: number) => (
    <NavLink
      to={to}
      onClick={onNavigate}
      className={({ isActive }) => `flex items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-[13.5px] transition-colors ${isActive ? "bg-surface-3 text-text" : "text-text-2 hover:bg-surface-2 hover:text-text"}`}
    >
      <span className="text-muted">{icon}</span>
      <span className="flex-1">{label}</span>
      {badge ? <span className="rounded-full bg-warn px-1.5 text-[10px] leading-4 font-semibold text-black">{badge}</span> : null}
    </NavLink>
  );

  const isDark = theme === "dark" || (theme === "system" && typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches);

  return (
    <aside className="flex h-full w-full flex-col bg-bg-2">
      <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
        <Logo size={24} />
        <span className="text-[15px] font-semibold tracking-tight">Drake</span>
        <span className={`ml-auto h-1.5 w-1.5 rounded-full ${connected ? "bg-ok" : "bg-muted"}`} title={connected ? "Live" : "Reconnecting…"} />
      </div>

      <div className="flex gap-2 px-3 pb-3">
        <button className="btn btn-outline h-9 flex-1 justify-start gap-2 px-3 text-text-2" onClick={onSearch}>
          <Search size={15} />
          <span className="flex-1 text-left text-[13px] text-muted">Search</span>
          <span className="kbd flex items-center gap-0.5">
            <Command size={10} />K
          </span>
        </button>
        <button className="btn btn-primary h-9 w-9 p-0" onClick={onNew} aria-label="New bot" title="New bot">
          <Plus size={17} />
        </button>
      </div>

      <nav className="space-y-0.5 px-2">
        {nav("/app/inbox", <Inbox size={16} />, "Inbox", approvals)}
      </nav>

      <div className="mt-3 flex-1 overflow-y-auto px-2 pb-2">
        {pinned.length > 0 && (
          <>
            <SectionLabel>Pinned</SectionLabel>
            {pinned.map((b) => (
              <BotRow key={b.id} bot={b} onNavigate={onNavigate} />
            ))}
          </>
        )}
        <SectionLabel action={<button className="text-muted hover:text-text" onClick={onNew} aria-label="New bot"><Plus size={13} /></button>}>Bots</SectionLabel>
        {unsectioned.map((b) => (
          <BotRow key={b.id} bot={b} onNavigate={onNavigate} />
        ))}
        {sections.map(([name, list]) => (
          <div key={name}>
            <SectionLabel>{name}</SectionLabel>
            {list.map((b) => (
              <BotRow key={b.id} bot={b} onNavigate={onNavigate} />
            ))}
          </div>
        ))}

        <SectionLabel action={<button className="text-muted hover:text-text" onClick={onNewGroup} aria-label="New group"><Plus size={13} /></button>}>Groups</SectionLabel>
        {groups.length === 0 && (
          <button onClick={onNewGroup} className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-[12.5px] text-muted hover:bg-surface-2">
            <Users size={14} /> Put 2–6 bots in a room
          </button>
        )}
        {groups.map((g) => (
          <NavLink
            key={g.id}
            to={`/app/group/${g.id}`}
            onClick={onNavigate}
            className={({ isActive }) => `flex items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-[13.5px] ${isActive ? "bg-surface-3 text-text" : "text-text-2 hover:bg-surface-2 hover:text-text"}`}
          >
            <Hash size={15} className="text-muted" />
            <span className="flex-1 truncate">{g.name}</span>
            <span className="flex -space-x-1.5">
              {g.botIds.slice(0, 3).map((id) => bots[id] && <Avatar key={id} emoji={bots[id].emoji} color={bots[id].color} size={18} />)}
            </span>
          </NavLink>
        ))}

        {hidden.length > 0 && (
          <>
            <button className="mt-3 flex w-full items-center gap-2 px-2.5 py-1 text-[11.5px] font-medium text-muted hover:text-text" onClick={() => setShowHidden((v) => !v)}>
              <EyeOff size={12} /> Hidden bots ({hidden.length}) <ChevronDown size={12} className={showHidden ? "rotate-180" : ""} />
            </button>
            {showHidden && hidden.map((b) => <BotRow key={b.id} bot={b} onNavigate={onNavigate} />)}
          </>
        )}
      </div>

      <div className="space-y-0.5 border-t border-line px-2 py-2">
        {nav("/app/computer", <Cpu size={16} />, "Computer")}
        {nav("/app/skills", <Sparkles size={16} />, "Skills & memory")}
        {nav("/app/connect", <Blocks size={16} />, "Connect apps")}
        {nav("/app/settings", <Settings size={16} />, "Settings")}
      </div>
      <div className="flex items-center gap-2 border-t border-line px-3 py-2.5">
        <button className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left" onClick={() => navigate("/app/settings")}>
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-3 text-xs font-semibold uppercase">{(me?.name || me?.email || "?").slice(0, 1)}</span>
          <span className="min-w-0">
            <span className="block truncate text-[12.5px] font-medium">{me?.name || "You"}</span>
            <span className="block truncate text-[11px] text-muted">{me?.email}</span>
          </span>
        </button>
        <button className="btn btn-ghost h-8 w-8 p-0" onClick={toggleTheme} aria-label="Toggle theme" title="Toggle theme">
          {isDark ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <button className="btn btn-ghost h-8 w-8 p-0" onClick={onLogout} aria-label="Log out" title="Log out">
          <LogOut size={15} />
        </button>
      </div>
    </aside>
  );
}

function SectionLabel({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mt-3 mb-1 flex items-center justify-between px-2.5 text-[11px] font-medium tracking-wide text-muted uppercase first:mt-0">
      <span>{children}</span>
      {action}
    </div>
  );
}
