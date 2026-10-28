// Status colours as token classes, so no component sets a colour through an inline style.
import type { BotStatus } from "@shipwith/core";

/** An agent's status dot: its fill, plus `text-*` for the working pulse's ring. */
export const STATUS_DOT: Record<BotStatus, string> = {
  working: "bg-foreground text-foreground",
  waiting: "bg-foreground text-foreground",
  error: "bg-destructive text-destructive",
  idle: "bg-tertiary text-tertiary",
};

/** The same dot on an avatar, cut out of it with a ring (waiting: a hollow ring). */
export const avatarDot = (s: BotStatus) => (s === "waiting" ? "bg-background text-foreground border-[2.5px] border-foreground" : `${STATUS_DOT[s]} border-2 border-background`);

/** A run's status dot. */
export const RUN_DOT: Record<string, string> = {
  completed: "bg-success",
  skipped: "bg-muted-foreground",
  failed: "bg-destructive",
  cancelled: "bg-muted-foreground",
  running: "bg-primary",
  queued: "bg-primary",
  waiting_approval: "bg-warning",
};

/** Categorical dots (chart hues), picked by a stable hash of a label. */
const CHART_DOTS = ["bg-chart-3", "bg-chart-4", "bg-chart-5", "bg-chart-2", "bg-chart-1", "bg-chart-6", "bg-chart-7"];
export function chartDot(label: string): string {
  let h = 0;
  for (const c of label) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return CHART_DOTS[h % CHART_DOTS.length];
}
