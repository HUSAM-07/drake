// The model picker's rules (03-connect-ux.md §6.1), kept out of the component: which connection
// marks the rail shows, which rows the list shows and why some are disabled, how Favorites and a
// search mix connections, the lock after a session's first turn, multi-select, keyboard movement,
// and the chip's one phrase ("Opus 5.5 · High ⚡") from the model's option descriptors.
import { unknownModel, type Model, type ModelSelection, type OptionDescriptor } from "@shipwith/core";
import type { ConnectionView } from "../../../lib/api";
import { continuationKey, isReady, type StatusView } from "../../../lib/connections.logic";

export interface PickerSource {
  conn: ConnectionView;
  status: StatusView;
  /** Null until loaded. */
  models: Model[] | null;
  /** Why this consumer can't use the connection at all (a bot on a driver chat doesn't run on yet). */
  unusable?: string | null;
}

export const FAVORITES = "favorites";

export const favoriteKey = (connectionId: string, model: string) => `${connectionId}|${model}`;

export interface RailItem {
  id: string;
  /** null for Favorites. */
  conn: ConnectionView | null;
  ready: boolean;
  tone: StatusView["tone"];
}

/** Favorites first (when there are any), then each connection that's switched on. */
export function railItems(sources: PickerSource[], favorites: string[]): RailItem[] {
  const items: RailItem[] = favorites.length ? [{ id: FAVORITES, conn: null, ready: true, tone: "quiet" }] : [];
  for (const s of sources) if (!s.conn.disabled) items.push({ id: s.conn.id, conn: s.conn, ready: isReady(s.status) && !s.unusable, tone: s.status.tone });
  return items;
}

export type Badge = "Update required" | "Limited" | "Legacy";

export interface PickerRow {
  key: string;
  connectionId: string;
  model: Model;
  /** The connection's label, when the list mixes connections (Favorites, search). */
  sub: string | null;
  badges: Badge[];
  favorite: boolean;
  selected: boolean;
  /** Why it can't be picked, for its tooltip; null when it can. */
  disabled: string | null;
}

export const LOCKED = "Starts a new session — use Hand off instead";

export interface RowContext {
  favorites: string[];
  selected: ModelSelection[];
  /** After a session's first turn: only connections with this continuation key can carry on. */
  lockKey?: string | null;
  /** Models hidden in Settings → Models (`connectionId|model`); a selected one still shows. */
  hidden?: string[];
}

const shown = (ctx: RowContext, connectionId: string, model: string) => !ctx.hidden?.includes(favoriteKey(connectionId, model)) || ctx.selected.some((x) => x.connectionId === connectionId && x.model === model);

function rowFor(s: PickerSource, model: Model, ctx: RowContext, mixed: boolean): PickerRow {
  const badges: Badge[] = [];
  if (model.status === "update_required") badges.push("Update required");
  if (model.status === "legacy") badges.push("Legacy");
  if (s.status.kind === "limited") badges.push("Limited");
  const disabled =
    s.unusable ??
    (ctx.lockKey && continuationKey(s.conn) !== ctx.lockKey
      ? LOCKED
      : model.status === "update_required"
        ? `Update ${s.conn.label} to use this model`
        : !isReady(s.status) && s.status.kind !== "limited"
          ? s.status.headline
          : null);
  return {
    key: favoriteKey(s.conn.id, model.id),
    connectionId: s.conn.id,
    model,
    sub: mixed ? s.conn.label : null,
    badges,
    favorite: ctx.favorites.includes(favoriteKey(s.conn.id, model.id)),
    selected: ctx.selected.some((x) => x.connectionId === s.conn.id && x.model === model.id),
    disabled,
  };
}

const matches = (m: Model, words: string[]) => words.every((w) => `${m.label} ${m.id} ${m.vendor}`.toLowerCase().includes(w));
const TIER: Record<Model["tier"], number> = { frontier: 0, strong: 1, fast: 2 };

/**
 * The list for a tab and a search. A search, or Favorites, mixes connections (rows get the
 * connection's name); a connection's own tab lists its models, strongest first, as served.
 */
export function pickerRows(sources: PickerSource[], tab: string, query: string, ctx: RowContext, limit = 80): PickerRow[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const live = sources.filter((s) => !s.conn.disabled);
  if (words.length) {
    const rows = live.flatMap((s) => (s.models ?? []).filter((m) => matches(m, words) && shown(ctx, s.conn.id, m.id)).map((m) => rowFor(s, m, ctx, true)));
    // Pickable ones first, then by tier; stable otherwise.
    return rows.sort((a, b) => Number(!!a.disabled) - Number(!!b.disabled) || TIER[a.model.tier] - TIER[b.model.tier]).slice(0, limit);
  }
  if (tab === FAVORITES) {
    return ctx.favorites.flatMap((key) => {
      const [id, ...rest] = key.split("|");
      const model = rest.join("|");
      const s = live.find((x) => x.conn.id === id);
      if (!s) return [];
      return [rowFor(s, s.models?.find((m) => m.id === model) ?? unknownModel(model), ctx, true)];
    });
  }
  const s = live.find((x) => x.conn.id === tab);
  if (!s?.models) return [];
  // A short list as served; a long one (OpenRouter's) leads with its strongest.
  const visible = s.models.filter((m) => shown(ctx, s.conn.id, m.id));
  const models = visible.length > 30 ? [...visible].sort((a, b) => TIER[a.tier] - TIER[b.tier]) : visible;
  return models.slice(0, limit).map((m) => rowFor(s, m, ctx, false));
}

/** The tab the picker opens on: the current selection's connection, else the first ready one. */
export function initialTab(sources: PickerSource[], selected: ModelSelection[], favorites: string[]): string {
  const cur = selected[0]?.connectionId;
  if (cur && sources.some((s) => s.conn.id === cur && !s.conn.disabled)) return cur;
  const rail = railItems(sources, favorites);
  return rail.find((r) => r.conn && r.ready)?.id ?? rail[0]?.id ?? FAVORITES;
}

/**
 * The selection after picking a row. A plain pick replaces it; with `additive` (Shift-click, when
 * the picker allows several) it toggles the row in or out, never leaving it empty.
 */
export function pick(selected: ModelSelection[], row: Pick<PickerRow, "connectionId" | "model">, additive: boolean): ModelSelection[] {
  const sel: ModelSelection = { connectionId: row.connectionId, model: row.model.id };
  if (!additive) {
    const same = selected.find((s) => s.connectionId === sel.connectionId && s.model === sel.model);
    return [same ?? sel];
  }
  const has = selected.some((s) => s.connectionId === sel.connectionId && s.model === sel.model);
  if (!has) return [...selected, sel];
  const rest = selected.filter((s) => !(s.connectionId === sel.connectionId && s.model === sel.model));
  return rest.length ? rest : selected;
}

/** The next pickable row from `from` (-1: none yet), wrapping; null when none is pickable. */
export function moveActive(rows: PickerRow[], from: number, delta: 1 | -1): number | null {
  const n = rows.length;
  for (let i = 1; i <= n; i++) {
    const j = (((from < 0 && delta < 0 ? 0 : from) + delta * i) % n + n) % n;
    if (!rows[j].disabled) return j;
  }
  return null;
}

/** ⌘1-9: the nth pickable row. */
export function shortcutRows(rows: PickerRow[]): Map<string, number> {
  const out = new Map<string, number>();
  let n = 0;
  for (const r of rows) {
    if (r.disabled) continue;
    if (++n > 9) break;
    out.set(r.key, n);
  }
  return out;
}

export function toggleFavorite(favorites: string[], key: string): string[] {
  return favorites.includes(key) ? favorites.filter((k) => k !== key) : [...favorites, key];
}

// ---------------------------------------------------------------- traits

/** A descriptor's value in a selection: the chosen one, or "default" (Provider default, an explicit choice). */
export function traitValue(d: OptionDescriptor, options: ModelSelection["options"]): string | boolean | "default" {
  const v = options?.find((o) => o.id === d.id)?.value;
  if (v === undefined) return "default";
  if (d.kind === "boolean") return typeof v === "boolean" ? v : "default";
  return typeof v === "string" && d.options.some((o) => o.id === v) ? v : "default";
}

/** Sets one option ("default" removes it, so the provider's own default applies). */
export function setTrait(options: ModelSelection["options"], id: string, value: string | boolean | "default"): ModelSelection["options"] {
  const rest = (options ?? []).filter((o) => o.id !== id);
  const next = value === "default" ? rest : [...rest, { id, value }];
  return next.length ? next : undefined;
}

/** A boolean option that means "faster" reads as ⚡ on the chip. */
const isFast = (d: OptionDescriptor) => d.kind === "boolean" && /fast/i.test(`${d.id} ${d.label}`);

/** The chip's phrase: "Opus 5.5 · High ⚡". Defaults say nothing. */
export function traitPhrase(model: Pick<Model, "label" | "options">, options: ModelSelection["options"]): string {
  const parts: string[] = [];
  let fast = false;
  for (const d of model.options ?? []) {
    const v = traitValue(d, options);
    if (v === "default") continue;
    if (d.kind === "select") parts.push(d.options.find((o) => o.id === v)?.label ?? String(v));
    else if (isFast(d)) fast = v === true;
    else if (v === true) parts.push(d.label);
  }
  const traits = parts.join(" · ");
  return `${model.label}${traits ? ` · ${traits}` : ""}${fast ? " ⚡" : ""}`;
}
