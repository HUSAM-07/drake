// The model picker (03-connect-ux.md §6.1): a 44px rail of connection marks (★ Favorites first),
// a search, and the list. Searching or Favorites mixes connections. A connection that isn't ready
// keeps its models listed but disabled, with its status and a link to its settings below, so
// nothing disappears silently. Keyboard: ↑↓ move, ↵ picks (⇧↵ adds, with `multiple`), ⌘1-9.
// The rules live in ModelPicker.logic.ts; this draws them.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { modelLabel, type ModelSelection, type OptionDescriptor } from "@shipwith/core";
import { Check, ChevronDown, Search, SlidersHorizontal, Star } from "@/components/icons";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { connectionsStore, ensureModels, SHARED_OPENROUTER } from "../../../lib/connections";
import { colorClass } from "../../../lib/connections.logic";
import { actions, useStore } from "../../../lib/store";
import { DriverMark } from "../../connect/ConnectionMark";
import { FAVORITES, initialTab, moveActive, pick, pickerRows, railItems, setTrait, shortcutRows, toggleFavorite, traitPhrase, traitValue, type PickerRow, type PickerSource } from "./ModelPicker.logic";

export interface ModelPickerProps {
  sources: PickerSource[];
  value: ModelSelection[];
  onChange: (value: ModelSelection[]) => void;
  /** Shift-click (⇧↵) picks several: one spec, several builders. */
  multiple?: boolean;
  /** After a session's first turn: only connections that can continue it. */
  lockKey?: string | null;
  /** Show the traits menu (effort, fast…) beside the model, for consumers that keep options. */
  traits?: boolean;
  /** The trigger's look: the composer's toolbar pill, or a plain outlined field (settings). */
  variant?: "toolbar" | "field";
  side?: "top" | "bottom";
  align?: "start" | "end";
  /** Shown when nothing is selected. */
  placeholder?: string;
  loading?: (connectionId: string) => boolean;
  failed?: (connectionId: string) => string | null;
}

const toolBtn = "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] text-foreground-2 transition-colors hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground";
const fieldBtn = "inline-flex h-9 min-w-0 items-center gap-2 rounded-lg border border-border bg-background px-2.5 text-[13.5px] text-foreground transition-colors hover:bg-muted data-[state=open]:bg-muted";

export function ModelPicker(props: ModelPickerProps) {
  const { sources, value, onChange, multiple = false, lockKey = null, traits = false, variant = "toolbar", side = "top", align = "end", placeholder = "Pick a model" } = props;
  const [open, setOpen] = useState(false);
  const favorites = useStore((s) => s.favorites);
  const hidden = useStore((s) => s.hiddenModels);
  const current = value[0] ?? null;
  const currentSource = current ? sources.find((s) => s.conn.id === current.connectionId) : undefined;
  const currentModel = current ? (currentSource?.models?.find((m) => m.id === current.model) ?? null) : null;

  // The chip needs the current model's label and options, so its connection's list loads up front.
  useEffect(() => {
    if (current && current.connectionId !== SHARED_OPENROUTER) ensureModels(current.connectionId);
  }, [current?.connectionId]); // eslint-disable-line react-hooks/exhaustive-deps

  const phrase = current ? traitPhrase(currentModel ?? { label: modelLabel(current.model) }, current.options) : placeholder;
  const chip = value.length > 1 ? `${phrase} +${value.length - 1}` : phrase;
  const viaLabel = currentSource ? ` on ${currentSource.conn.label}` : "";
  const descriptors = traits ? (currentModel?.options ?? []) : [];

  return (
    <span className="inline-flex min-w-0 items-center">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className={cn(variant === "toolbar" ? toolBtn : fieldBtn, "min-w-0")} aria-label={`Model: ${chip}${viaLabel}`}>
            {currentSource && <DriverMark driverId={currentSource.conn.driverId} size={13} />}
            <span className={cn("truncate", variant === "toolbar" ? "max-w-[170px]" : "max-w-[260px]")}>{chip}</span>
            {/* In settings a chain can hold two accounts of one vendor: name the connection. */}
            {variant === "field" && currentSource && <span className="hidden truncate text-[12.5px] text-muted-foreground sm:inline">{currentSource.conn.label}</span>}
            <ChevronDown size={13} className={cn("shrink-0 transition-transform", open && "rotate-180")} />
          </button>
        </PopoverTrigger>
        <PopoverContent
          side={side}
          align={align}
          sideOffset={10}
          collisionPadding={12}
          // Focus the search, not the first rail button (its focus ring would read as the selection).
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.querySelector<HTMLInputElement>("input")?.focus();
          }}
          // flex-row and gap-0 override PopoverContent's own flex-col and gap: the rail sits beside the list.
          className="h-[min(440px,62dvh)] w-[min(400px,calc(100vw-1.5rem))] flex-row gap-0 overflow-hidden rounded-2xl p-0"
        >
          {open && (
            <PickerBody
              {...props}
              favorites={favorites}
              hidden={hidden}
              multiple={multiple}
              lockKey={lockKey}
              onPick={(next, close) => {
                onChange(next);
                if (close) setOpen(false);
              }}
              onClose={() => setOpen(false)}
            />
          )}
        </PopoverContent>
      </Popover>
      {descriptors.length > 0 && current && <TraitsMenu descriptors={descriptors} selection={current} onChange={(sel) => onChange([sel, ...value.slice(1)])} />}
    </span>
  );
}

function PickerBody({ sources, value, multiple, lockKey, favorites, hidden, loading, failed, onPick, onClose }: ModelPickerProps & { favorites: string[]; hidden: string[]; multiple: boolean; lockKey: string | null; onPick: (v: ModelSelection[], close: boolean) => void; onClose: () => void }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState(() => initialTab(sources, value, favorites));
  const [q, setQ] = useState("");
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);
  const rail = railItems(sources, favorites);
  const searching = q.trim().length > 0;

  // Runners come and go (a laptop sleeps): every open shows where each connection stands now.
  useEffect(() => void connectionsStore.refresh(), []);

  // Load what the list needs: the tab's connection, every favorite's, or everything for a search.
  useEffect(() => {
    const ids = searching ? sources.map((s) => s.conn.id) : tab === FAVORITES ? [...new Set(favorites.map((f) => f.split("|")[0]))] : [tab];
    for (const id of ids) if (sources.some((s) => s.conn.id === id)) ensureModels(id);
  }, [tab, searching, sources.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => pickerRows(sources, tab, q, { favorites, selected: value, lockKey, hidden }), [sources, tab, q, favorites, value, lockKey, hidden]);
  const shortcuts = useMemo(() => shortcutRows(rows), [rows]);
  useEffect(() => setActive(-1), [tab, q]);
  useEffect(() => {
    if (active >= 0) listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (row: PickerRow, additive: boolean) => {
    if (row.disabled) return;
    const next = pick(value, row, additive && multiple);
    onPick(next, !(additive && multiple));
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = moveActive(rows, active, e.key === "ArrowDown" ? 1 : -1);
      if (n !== null) setActive(n);
    } else if (e.key === "Enter" && active >= 0 && rows[active]) {
      e.preventDefault();
      choose(rows[active], e.shiftKey);
    } else if ((e.metaKey || e.ctrlKey) && /^[1-9]$/.test(e.key)) {
      const row = rows.find((r) => shortcuts.get(r.key) === Number(e.key));
      if (row) {
        e.preventDefault();
        choose(row, e.shiftKey);
      }
    }
  };

  const tabSource = sources.find((s) => s.conn.id === tab);
  const notReady = !searching && tabSource && (tabSource.unusable || (tabSource.status.tone !== "quiet" && tabSource.status.kind !== "limited")) ? tabSource : null;
  const tabLoading = !searching && tab !== FAVORITES && (loading?.(tab) ?? false);
  const tabError = !searching && tab !== FAVORITES ? (failed?.(tab) ?? null) : null;
  const activeId = active >= 0 && rows[active] ? `model-opt-${active}` : undefined;
  const title = searching ? "All connections" : tab === FAVORITES ? "Favorites" : (tabSource?.conn.label ?? "");

  if (!sources.length) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-[13.5px] text-foreground-2">Connect a model to choose from: your Claude or ChatGPT plan, or an API key.</p>
        <button
          type="button"
          className="btn btn-primary h-9 text-[13px]"
          onClick={() => {
            onClose();
            navigate("/app/settings/models/new");
          }}
        >
          Add a connection
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="flex w-11 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-border bg-card py-2" role="group" aria-label="Connections">
        {rail.map((r) => {
          const on = !searching && r.id === tab;
          const tint = colorClass(r.conn?.color);
          return (
            <button
              key={r.id}
              type="button"
              title={r.conn ? r.conn.label : "Favorites"}
              aria-label={r.conn ? r.conn.label : "Favorites"}
              aria-pressed={on}
              onClick={() => {
                setTab(r.id);
                setQ("");
              }}
              className={cn("relative flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent", on && "bg-accent text-foreground", tint && !on && tint.text)}
            >
              {r.conn ? <DriverMark driverId={r.conn.driverId} /> : <Star size={15} weight={on ? "fill" : "regular"} />}
              {tint && <span className={cn("absolute bottom-0.5 left-1/2 h-0.5 w-3 -translate-x-1/2 rounded-full", tint.dot)} aria-hidden />}
              {(r.tone === "warn" || r.tone === "error") && <span className={cn("absolute top-1 right-1 h-1.5 w-1.5 rounded-full ring-2 ring-card", r.tone === "error" ? "bg-destructive" : "bg-flare")} aria-hidden />}
            </button>
          );
        })}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <span className="min-w-0 shrink truncate text-[12px] text-muted-foreground">{title}</span>
          <label className="ml-auto flex min-w-0 flex-1 items-center gap-1.5 text-muted-foreground">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onKey}
              placeholder="Search models"
              aria-label="Search models"
              role="combobox"
              aria-expanded
              aria-controls="model-picker-list"
              aria-activedescendant={activeId}
              className="min-w-0 flex-1 bg-transparent text-right text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
            />
            <Search size={13} />
          </label>
        </div>
        <div ref={listRef} id="model-picker-list" role="listbox" aria-label="Models" aria-multiselectable={multiple || undefined} className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {rows.map((r, i) => (
            <Row
              key={`${r.key}-${i}`}
              row={r}
              index={i}
              active={i === active}
              shortcut={shortcuts.get(r.key)}
              onPick={(additive) => choose(r, additive)}
              onHover={() => !r.disabled && setActive(i)}
              onStar={() => actions.setFavorites(toggleFavorite(favorites, r.key))}
            />
          ))}
          {rows.length === 0 && (
            <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">
              {tabError ? tabError : tabLoading || (searching && sources.some((s) => loading?.(s.conn.id))) ? "Loading models…" : searching ? "No model matches." : tab === FAVORITES ? "Star a model to keep it here." : "No models here yet."}
            </p>
          )}
        </div>
        {notReady && (
          <div className="flex items-center gap-2 border-t border-border px-3 py-2.5">
            <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", notReady.status.tone === "error" ? "bg-destructive" : notReady.status.tone === "pending" ? "bg-muted-foreground" : "bg-flare")} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-[12.5px]">
              <span className="font-medium">{notReady.unusable ?? notReady.status.headline}</span>
              {!notReady.unusable && notReady.status.detail && <span className="text-muted-foreground"> · {notReady.status.detail}</span>}
            </span>
            {notReady.conn.id !== SHARED_OPENROUTER && (
              <button
                type="button"
                className="shrink-0 text-[12.5px] font-medium text-brand hover:underline"
                onClick={() => {
                  onClose();
                  navigate(`/app/settings/models/${notReady.conn.id}`);
                }}
              >
                Open settings
              </button>
            )}
          </div>
        )}
        {multiple && !notReady && <p className="border-t border-border px-3 py-2 text-[11.5px] text-muted-foreground">⇧-click to pick several: one spec, a branch each.</p>}
      </div>
    </>
  );
}

function Row({ row, index, active, shortcut, onPick, onHover, onStar }: { row: PickerRow; index: number; active: boolean; shortcut?: number; onPick: (additive: boolean) => void; onHover: () => void; onStar: () => void }) {
  const body: ReactNode = (
    <div
      id={`model-opt-${index}`}
      data-index={index}
      role="option"
      aria-selected={row.selected}
      aria-disabled={!!row.disabled || undefined}
      onMouseMove={onHover}
      onClick={(e) => onPick(e.shiftKey)}
      className={cn(
        "group flex w-full cursor-default items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors",
        row.disabled ? "opacity-50" : "hover:bg-accent",
        active && "bg-accent",
        row.selected && !active && "bg-muted",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[14px]">{row.model.label}</span>
          {row.badges.map((b) => (
            <span key={b} className={cn("shrink-0 rounded-full px-1.5 py-px text-[10.5px] font-medium", b === "Legacy" ? "bg-muted text-muted-foreground" : "bg-flare-subtle text-flare")}>
              {b}
            </span>
          ))}
        </span>
        {row.sub && <span className="block truncate text-[12px] text-muted-foreground">{row.sub}</span>}
      </span>
      <button
        type="button"
        tabIndex={-1}
        aria-label={row.favorite ? `Unstar ${row.model.label}` : `Star ${row.model.label}`}
        onClick={(e) => {
          e.stopPropagation();
          onStar();
        }}
        className={cn("shrink-0 rounded-md p-0.5 text-muted-foreground transition-opacity hover:text-foreground", row.favorite ? "text-foreground opacity-100" : "opacity-0 group-hover:opacity-100 group-aria-selected:opacity-100", active && "opacity-100")}
      >
        <Star size={13} weight={row.favorite ? "fill" : "regular"} />
      </button>
      {shortcut && <span className="hidden w-6 shrink-0 text-right text-[11px] text-tertiary tabular-nums sm:block">⌘{shortcut}</span>}
      <span className="flex w-4 shrink-0 justify-center">{row.selected && <Check size={14} weight="bold" className="text-brand" />}</span>
    </div>
  );
  if (!row.disabled) return body;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{body}</TooltipTrigger>
      <TooltipContent side="left">{row.disabled}</TooltipContent>
    </Tooltip>
  );
}

/** The model's knobs, from its option descriptors; "Provider default" is a choice of its own. */
function TraitsMenu({ descriptors, selection, onChange }: { descriptors: OptionDescriptor[]; selection: ModelSelection; onChange: (s: ModelSelection) => void }) {
  const set = (id: string, v: string | boolean | "default") => onChange({ ...selection, options: setTrait(selection.options, id, v) });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Model options" className="-ml-1 flex h-9 w-8 items-center justify-center rounded-full text-foreground-2 transition-colors hover:bg-accent hover:text-foreground data-[state=open]:bg-accent">
          <SlidersHorizontal size={14} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" sideOffset={10} collisionPadding={12} className="w-56 rounded-2xl p-1.5">
        {descriptors.map((d, i) => (
          <div key={d.id}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="text-[12px] font-normal text-muted-foreground">{d.label}</DropdownMenuLabel>
            {d.kind === "select" ? (
              <DropdownMenuRadioGroup value={String(traitValue(d, selection.options))} onValueChange={(v) => set(d.id, v)}>
                <DropdownMenuRadioItem value="default" className="rounded-xl">
                  Provider default
                </DropdownMenuRadioItem>
                {d.options.map((o) => (
                  <DropdownMenuRadioItem key={o.id} value={o.id} className="rounded-xl">
                    {o.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            ) : (
              <DropdownMenuCheckboxItem checked={traitValue(d, selection.options) === true} onCheckedChange={(c) => set(d.id, c ? true : "default")} className="rounded-xl">
                {d.label}
              </DropdownMenuCheckboxItem>
            )}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
