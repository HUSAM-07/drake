import { Blocks, ChevronDown, Cpu, EyeOff, Hash, Inbox, LogOut, Moon, Plus, Search, Settings, Sparkles, Sun, Users } from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import type { BotSummary } from "@shipwith/core";
import { useStore } from "../lib/store";
import { morphSpring } from "../lib/liquid";
import { Avatar, LiquidButton, Logo, timeAgo } from "./ui";

export function useTheme(): [boolean, () => void] {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  const toggle = () => {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("shipwith.theme", next);
    } catch {
      // ignore
    }
    setDark(!dark);
  };
  return [dark, toggle];
}

const rowClass = (active: boolean) => `group relative isolate flex items-center gap-2.5 rounded-[14px] px-2 py-[7px] transition-colors duration-200 ${active ? "" : "hover:bg-surface-2"}`;

/** The selection is one drop of glass that flows from row to row (shared layout). */
function Selection({ active }: { active: boolean }) {
  return active ? (
    <motion.span
      layoutId="sidebar-selection"
      transition={morphSpring}
      className="absolute inset-0 -z-[1] rounded-[14px] bg-surface-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_0_0_1px_var(--line),0_6px_16px_-8px_rgb(0_0_0/0.6)]"
    />
  ) : null;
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
    <NavLink to={`/app/bot/${bot.id}`} onClick={onNavigate} className={({ isActive }) => rowClass(isActive)}>
      {({ isActive }) => (
        <>
      <Selection active={isActive} />
      <Avatar emoji={bot.emoji} color={bot.color} size={34} status={bot.status} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-1.5">
          <span className={`truncate text-[15px] tracking-[-0.02em] ${bot.unread ? "font-semibold" : "font-medium"}`}>{bot.name}</span>
          {bot.lastMessage && <span className="ml-auto shrink-0 text-[12px] text-muted">{timeAgo(bot.lastMessage.at)}</span>}
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`truncate text-[13px] ${bot.status === "working" || bot.status === "waiting" ? "text-text-2" : "text-muted"}`}>{sub}</span>
          {bot.attention > 0 ? (
            <span className="orb-pulse ml-auto flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-semibold text-on-accent">{bot.attention}</span>
          ) : bot.unread > 0 ? (
            <span className="ml-auto flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-surface-3 px-1 text-[11px] font-semibold text-text shadow-[inset_0_0_0_1px_var(--line-2)]" aria-label={`${bot.unread} unread`}>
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
    <div className="mt-4 mb-1 flex items-center justify-between px-2.5 text-[12px] font-semibold tracking-[-0.005em] text-muted first:mt-1">
      <span>{children}</span>
      {action}
    </div>
  );
}

export function Sidebar({ onNew, onNewGroup, onSearch, onLogout, onNavigate }: { onNew: () => void; onNewGroup: () => void; onSearch: () => void; onLogout: () => void; onNavigate?: () => void }) {
  const bots = useStore((s) => s.bots);
  const groups = useStore((s) => s.groups);
  const approvals = useStore((s) => s.approvals.length);
  const me = useStore((s) => s.me);
  const connected = useStore((s) => s.connected);
  const [showHidden, setShowHidden] = useState(false);
  const [dark, toggleTheme] = useTheme();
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

  const nav = (to: string, icon: ReactNode, label: string, badge?: number) => (
    <NavLink to={to} onClick={onNavigate} className={({ isActive }) => `${rowClass(isActive)} px-2.5 py-2 text-[15px] font-medium tracking-[-0.02em]`}>
      {({ isActive }) => (
        <>
          <Selection active={isActive} />
          <span className={`flex h-7 w-7 items-center justify-center ${isActive ? "text-text" : "text-muted"}`}>{icon}</span>
          <span className="flex-1">{label}</span>
          {badge ? <span className="orb-pulse flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[11px] font-semibold text-on-accent">{badge}</span> : null}
        </>
      )}
    </NavLink>
  );

  const iconBtn = "flex h-8 w-8 items-center justify-center rounded-full text-text-2 transition-colors hover:bg-surface-3 hover:text-text";

  return (
    <aside className="glass flex h-full w-full flex-col overflow-hidden rounded-[var(--radius-2xl)]">
      <div className="relative flex items-center gap-2.5 px-4 pt-4 pb-3">
        <Logo size={30} />
        <span className="text-[19px] font-bold tracking-[-0.03em]">shipwith</span>
        <span className={`ml-1 h-2 w-2 rounded-full ${connected ? "bg-[var(--text)] shadow-[0_0_8px_var(--text)]" : "bg-faint"}`} title={connected ? "Live" : "Reconnecting…"} />
        <LiquidButton className="btn-glass btn-icon ml-auto h-8 w-8" onClick={onNew} aria-label="New bot" title="New bot">
          <Plus size={18} strokeWidth={2.2} />
        </LiquidButton>
      </div>

      <div className="relative px-3 pb-2">
        <button onClick={onSearch} className="flex h-9 w-full items-center gap-2 rounded-[12px] bg-surface-2 px-3 text-left text-[15px] text-muted shadow-[inset_0_0_0_1px_var(--line)] transition-colors hover:bg-surface-3">
          <Search size={16} strokeWidth={2.2} />
          <span className="flex-1">Search</span>
          <span className="kbd">⌘K</span>
        </button>
      </div>

      <nav className="relative space-y-0.5 px-2">{nav("/app/inbox", <Inbox size={19} strokeWidth={2} />, "Inbox", approvals)}</nav>

      <div className="relative flex-1 overflow-y-auto px-2 pb-2">
        {pinned.length > 0 && (
          <>
            <SectionLabel>Pinned</SectionLabel>
            {pinned.map((b) => (
              <BotRow key={b.id} bot={b} onNavigate={onNavigate} />
            ))}
          </>
        )}
        <SectionLabel action={<button className="text-muted transition-colors hover:text-text" onClick={onNew} aria-label="New bot"><Plus size={16} strokeWidth={2.4} /></button>}>Bots</SectionLabel>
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

        <SectionLabel action={<button className="text-muted transition-colors hover:text-text" onClick={onNewGroup} aria-label="New group"><Plus size={16} strokeWidth={2.4} /></button>}>Groups</SectionLabel>
        {groups.length === 0 && (
          <button onClick={onNewGroup} className={`${rowClass(false)} w-full text-left text-[14px] text-muted`}>
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-[11px] border border-dashed border-line-2"><Users size={16} /></span>
            Put 2–6 bots in a room
          </button>
        )}
        {groups.map((g) => (
          <NavLink key={g.id} to={`/app/group/${g.id}`} onClick={onNavigate} className={({ isActive }) => rowClass(isActive)}>
            {({ isActive }) => (
              <>
            <Selection active={isActive} />
            <span className="avatar-shape flex h-[34px] w-[34px] items-center justify-center bg-[linear-gradient(160deg,var(--g-500),var(--g-200))] text-text shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_0_0_1px_var(--line)]">
              <Hash size={17} strokeWidth={2.4} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium tracking-[-0.02em]">{g.name}</span>
              <span className="flex -space-x-1.5 pt-0.5">
                {g.botIds.slice(0, 4).map((id) => bots[id] && <Avatar key={id} emoji={bots[id].emoji} color={bots[id].color} size={16} />)}
              </span>
            </span>
              </>
            )}
          </NavLink>
        ))}

        {hidden.length > 0 && (
          <>
            <button className="mt-4 flex w-full items-center gap-1.5 px-2.5 py-1 text-[12px] font-semibold text-muted hover:text-text" onClick={() => setShowHidden((v) => !v)}>
              <EyeOff size={13} /> Hidden ({hidden.length}) <ChevronDown size={13} className={`transition-transform ${showHidden ? "rotate-180" : ""}`} />
            </button>
            {showHidden && hidden.map((b) => <BotRow key={b.id} bot={b} onNavigate={onNavigate} />)}
          </>
        )}
      </div>

      <div className="relative space-y-0.5 border-t border-line px-2 py-2">
        {nav("/app/computer", <Cpu size={19} strokeWidth={2} />, "Computer")}
        {nav("/app/skills", <Sparkles size={19} strokeWidth={2} />, "Skills & Memory")}
        {nav("/app/connect", <Blocks size={19} strokeWidth={2} />, "Connect Apps")}
        {nav("/app/settings", <Settings size={19} strokeWidth={2} />, "Settings")}
      </div>
      <div className="relative flex items-center gap-1 border-t border-line px-3 py-2.5">
        <button className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl text-left" onClick={() => navigate("/app/settings")}>
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-[13px] font-semibold text-on-accent uppercase shadow-[inset_0_1px_0_rgb(255_255_255/0.35)]">
            {(me?.name || me?.email || "?").slice(0, 1)}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-semibold tracking-[-0.02em]">{me?.name || "You"}</span>
            <span className="block truncate text-[12px] text-muted">{me?.email}</span>
          </span>
        </button>
        <button className={iconBtn} onClick={toggleTheme} aria-label="Toggle appearance" title="Toggle appearance">
          {dark ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        <button className={iconBtn} onClick={onLogout} aria-label="Log out" title="Log out">
          <LogOut size={17} />
        </button>
      </div>
    </aside>
  );
}
