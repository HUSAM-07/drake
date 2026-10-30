// Which agents the sidebar shows where: pinned first, then under their project, then the rest.
// Needs you first, then the latest activity (packages/core/src/sidebar.ts holds those rules).
import { matchesFilter, orderBots, SIDEBAR_FILTERS, type BotSummary, type Project, type SidebarFilter } from "@shipwith/core";

export interface SidebarSections {
  pinned: BotSummary[];
  /** Every project, in the given order, with its unpinned agents (possibly none). */
  byProject: Map<string, BotSummary[]>;
  /** Unpinned agents with no project, or a project that no longer exists. */
  loose: BotSummary[];
  /** The list a filter other than "all" shows instead (empty for "all"). */
  filtered: BotSummary[];
  counts: Record<SidebarFilter, number>;
}

export function sidebarSections(all: BotSummary[], projects: Pick<Project, "id">[], query: string, filter: SidebarFilter): SidebarSections {
  const visible = orderBots(all, "all", query);
  const known = new Set(projects.map((p) => p.id));
  const byProject = new Map<string, BotSummary[]>(projects.map((p) => [p.id, []]));
  for (const b of visible) if (!b.pinned && b.projectId && known.has(b.projectId)) byProject.get(b.projectId)!.push(b);
  return {
    pinned: visible.filter((b) => b.pinned),
    byProject,
    loose: visible.filter((b) => !b.pinned && !(b.projectId && known.has(b.projectId))),
    filtered: filter === "all" ? [] : orderBots(all, filter, query),
    counts: Object.fromEntries(SIDEBAR_FILTERS.map((f) => [f.id, all.filter((b) => matchesFilter(b, f.id)).length])) as Record<SidebarFilter, number>,
  };
}
