// How the app's sidebar orders and filters agents. Pure, so the rules are tested in one place.
//
// Order: agents that need you come first (an approval waiting, or the agent waiting for you), then
// the most recent activity (its last message, or when it was made), newest first; name breaks ties
// so the list never shuffles between renders.
//
// Filters: "all" is everything not archived; "needs-you" includes archived agents too, because
// anything blocked on you should never be out of sight; "unread" and "working" skip archived ones;
// "archived" is only those.
import type { BotSummary } from "./protocol";

export type SidebarFilter = "all" | "needs-you" | "unread" | "working" | "archived";

export const SIDEBAR_FILTERS: { id: SidebarFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "needs-you", label: "Needs you" },
  { id: "unread", label: "Unread" },
  { id: "working", label: "Working" },
  { id: "archived", label: "Archived" },
];

type SidebarBot = Pick<BotSummary, "name" | "handle" | "label" | "lastMessage" | "createdAt" | "hidden" | "status" | "unread" | "attention">;

/** An approval is waiting, or the agent is waiting for you. */
export function needsYou(b: SidebarBot): boolean {
  return b.attention > 0 || b.status === "waiting";
}

/** When the agent last did something worth surfacing (its last message, else when it was made). */
export function lastActivity(b: SidebarBot): number {
  return b.lastMessage?.at ?? b.createdAt ?? 0;
}

export function matchesFilter(b: SidebarBot, filter: SidebarFilter): boolean {
  switch (filter) {
    case "all":
      return !b.hidden;
    case "needs-you":
      return needsYou(b);
    case "unread":
      return !b.hidden && (b.unread > 0 || b.attention > 0);
    case "working":
      return !b.hidden && b.status === "working";
    case "archived":
      return !!b.hidden;
  }
}

/** Matches a search box value against a bot (name, handle, label, last message), ignoring case. */
export function matchesQuery(b: SidebarBot, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || `${b.name} ${b.handle} ${b.label ?? ""} ${b.lastMessage?.text ?? ""}`.toLowerCase().includes(q);
}

/** Needs-you first, then latest activity, then name. */
export function compareBots(a: SidebarBot, b: SidebarBot): number {
  return Number(needsYou(b)) - Number(needsYou(a)) || lastActivity(b) - lastActivity(a) || a.name.localeCompare(b.name);
}

/** The bots the sidebar shows for a filter and search, in order. */
export function orderBots<T extends SidebarBot>(bots: T[], filter: SidebarFilter, query = ""): T[] {
  return bots.filter((b) => matchesFilter(b, filter) && matchesQuery(b, query)).sort(compareBots);
}
