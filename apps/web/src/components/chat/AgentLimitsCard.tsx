// The agent's budget at a glance: its context window as one bar split by what fills it, and the
// usage limits on what it runs on. Our own build of the behaviour BoardUI's Agent Limits Card
// describes (a Pro component, so nothing is copied): clicking the context window grows the card to
// show each bucket, the free space and buckets that don't count yet, and a bucket with several
// members opens to list them. Presentational: ComposerStatus supplies shipwith's data.
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight } from "@/components/icons";

export interface ContextSegment {
  id: string;
  label: string;
  tokens: number;
  /** Classes that colour the segment (a fill), e.g. "cm-file bg-kind". */
  tone?: string;
  /** Listed with a dash and left out of the bar and the total (loaded on demand). */
  deferred?: boolean;
  /** Members, listed when the bucket opens (only buckets with two or more get a toggle). */
  items?: { label: string; tokens: number }[];
}

export interface UsageLimit {
  label: string;
  /** Share used, 0–1. Null: nothing to measure against, so no bar. */
  used: number | null;
  /** When it resets, or what it is ("Resets in 2 hr 46 min"). */
  detail?: string;
  /** The readout on the right; defaults to the percentage. */
  value?: string;
}

export interface AgentLimitsCardProps {
  context: {
    max: number;
    segments: ContextSegment[];
    /** A line across the bar (where the conversation gets compacted). */
    marker?: { at: number; label: string };
  };
  plan?: string;
  planHref?: string;
  limits?: UsageLimit[];
  /** Spend figures without caps, shown as a row of small stats. */
  stats?: { label: string; value: string }[];
  /** Shown when there are no limits to list (a provider that doesn't report usage). */
  limitsNote?: ReactNode;
  defaultExpanded?: boolean;
  onExpandedChange?: (open: boolean) => void;
  className?: string;
}

export const formatTokens = (n: number) =>
  n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n);
const pct = (n: number, of: number) => (of > 0 ? (n / of) * 100 : 0);
const pctLabel = (n: number) => (n > 0 && n < 0.1 ? "<0.1%" : `${n >= 10 || n === 0 ? Math.round(n) : n.toFixed(1)}%`);

/** Bar and readout colour by how full it is. */
export const fullness = (share: number) => (share >= 0.9 ? "bg-destructive" : share >= 0.7 ? "bg-warning" : "bg-foreground");

export function AgentLimitsCard({ context, plan, planHref, limits = [], stats = [], limitsNote, defaultExpanded = false, onExpandedChange, className = "" }: AgentLimitsCardProps) {
  const [open, setOpen] = useState(defaultExpanded);
  const reduced = useReducedMotion();
  const panel = useId();
  const counted = context.segments.filter((s) => !s.deferred);
  const used = counted.reduce((n, s) => n + s.tokens, 0);
  const free = Math.max(0, context.max - used);
  const toggle = () => {
    setOpen(!open);
    onExpandedChange?.(!open);
  };
  return (
    <div className={`w-full text-[13px] ${className}`}>
      <section className="p-4 pb-3">
        <button type="button" onClick={toggle} aria-expanded={open} aria-controls={panel} className="group -m-1.5 block w-[calc(100%+0.75rem)] rounded-xl p-1.5 text-left transition-colors hover:bg-muted">
          <span className="flex items-baseline gap-2">
            <span className="flex items-center gap-1 font-medium">
              Context window
              <ChevronDown size={13} weight="bold" className={`text-tertiary transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
            </span>
            <span className="ml-auto text-[12px] tabular-nums text-muted-foreground">
              {formatTokens(used)} / {formatTokens(context.max)} ({pctLabel(pct(used, context.max))})
            </span>
          </span>
          <span className="relative mt-2 flex h-2 overflow-hidden rounded-full bg-muted">
            {counted.map((s) => (
              <span key={s.id} className={`h-full shrink-0 border-r border-background last:border-r-0 ${s.tone ?? "bg-foreground"}`} style={{ width: `${pct(s.tokens, context.max)}%` }} />
            ))}
            {context.marker && <span className="absolute inset-y-0 w-px bg-foreground/60" style={{ left: `${pct(context.marker.at, context.max)}%` }} title={context.marker.label} />}
          </span>
        </button>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              id={panel}
              initial={reduced ? false : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: reduced ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <ul className="mt-3 space-y-0.5">
                {context.segments.map((s) => (
                  <Bucket key={s.id} segment={s} max={context.max} />
                ))}
                <li className="flex items-center gap-2 px-1.5 py-1 text-muted-foreground">
                  <span className="size-2 shrink-0 rounded-full ring-1 ring-border ring-inset" />
                  <span className="flex-1">Free space</span>
                  <span className="tabular-nums">{formatTokens(free)}</span>
                  <span className="w-11 text-right tabular-nums">{pctLabel(pct(free, context.max))}</span>
                </li>
              </ul>
              {context.marker && <p className="mt-2 px-1.5 text-[12px] text-muted-foreground">{context.marker.label}</p>}
            </motion.div>
          )}
        </AnimatePresence>
      </section>
      <section className="border-t border-border p-4 pt-3">
        <div className="mb-2 flex items-center gap-2">
          <span className="font-medium">Plan usage limits</span>
          {plan && <span className="rounded-full bg-muted px-2 py-0.5 text-[11.5px] font-medium capitalize">{plan}</span>}
          {planHref && (
            <Link to={planHref} className="ml-auto text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
              Manage
            </Link>
          )}
        </div>
        {limits.length > 0 ? (
          <ul className="space-y-3">
            {limits.map((l) => (
              <li key={l.label}>
                <div className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block">{l.label}</span>
                    {l.detail && <span className="block text-[12px] text-muted-foreground">{l.detail}</span>}
                  </span>
                  <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{l.value ?? (l.used != null ? `${Math.round(l.used * 100)}% used` : "")}</span>
                </div>
                {l.used != null && (
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={l.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(l.used * 100)}>
                    <div className={`h-full rounded-full ${fullness(l.used)}`} style={{ width: `${Math.min(100, l.used * 100)}%` }} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          limitsNote && <p className="text-[12.5px] text-muted-foreground">{limitsNote}</p>
        )}
        {stats.length > 0 && (
          <dl className={`grid grid-cols-3 gap-2 ${limits.length || limitsNote ? "mt-3" : ""}`}>
            {stats.map((s) => (
              <div key={s.label} className="rounded-lg bg-muted px-2.5 py-1.5">
                <dt className="text-[11.5px] text-muted-foreground">{s.label}</dt>
                <dd className="font-medium tabular-nums">{s.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </div>
  );
}

function Bucket({ segment: s, max }: { segment: ContextSegment; max: number }) {
  const [open, setOpen] = useState(false);
  const many = (s.items?.length ?? 0) > 1;
  const row = (
    <>
      <span className={`size-2 shrink-0 rounded-full ${s.deferred ? "ring-1 ring-border ring-inset" : (s.tone ?? "bg-foreground")}`} />
      <span className="flex min-w-0 flex-1 items-center gap-1">
        <span className="truncate">{s.label}</span>
        {many && (
          <>
            <span className="shrink-0 text-[12px] text-muted-foreground">{s.items!.length}</span>
            <ChevronRight size={11} weight="bold" className={`shrink-0 text-tertiary transition-transform duration-200 ${open ? "rotate-90" : ""}`} />
          </>
        )}
      </span>
      <span className="tabular-nums text-muted-foreground">{s.deferred ? "—" : formatTokens(s.tokens)}</span>
      <span className="w-11 text-right tabular-nums text-muted-foreground">{s.deferred ? "" : pctLabel(pct(s.tokens, max))}</span>
    </>
  );
  return (
    <li>
      {many ? (
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-muted">
          {row}
        </button>
      ) : (
        <div className="flex items-center gap-2 px-1.5 py-1">{row}</div>
      )}
      {many && open && (
        <ul className="mb-1 ml-[1.15rem] border-l border-border pl-2.5">
          {s.items!.map((m, i) => (
            <li key={`${m.label}-${i}`} className="flex items-center gap-2 py-0.5 text-[12px] text-muted-foreground">
              <span className="min-w-0 flex-1 truncate">{m.label}</span>
              <span className="tabular-nums">{formatTokens(m.tokens)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
