// Small pieces Settings → Models shares: the status dot (only for warnings and errors, so healthy
// rows stay quiet), usage bars (brand blue; the attention colour from 90%), a copyable command,
// and a titled section.
import type { ReactNode } from "react";
import { Copy, Terminal } from "@/components/icons";
import { cn } from "@/lib/utils";
import { shortTime, type StatusTone, type UsageBar } from "../../../lib/connections.logic";
import { toast } from "../../../lib/store";

export function StatusDot({ tone, className }: { tone: StatusTone; className?: string }) {
  if (tone !== "warn" && tone !== "error") return null;
  return <span aria-hidden className={cn("inline-block h-2 w-2 shrink-0 rounded-full", tone === "error" ? "bg-destructive" : "bg-flare", className)} />;
}

export function UsageBars({ bars, now, detailed = false }: { bars: UsageBar[]; now: number; detailed?: boolean }) {
  if (!bars.length) return null;
  return (
    <div className={cn("space-y-1.5", !detailed && "space-y-1")}>
      {bars.map((b) => (
        <div key={b.id}>
          {detailed && (
            <div className="mb-1 flex items-baseline justify-between gap-2 text-[12.5px]">
              <span className="text-foreground-2">{b.label}</span>
              <span className="text-muted-foreground tabular-nums">
                {b.percent}%{b.resetsAt ? ` · resets ${shortTime(b.resetsAt, now)}` : ""}
              </span>
            </div>
          )}
          <div className={cn("overflow-hidden rounded-full bg-muted", detailed ? "h-1.5" : "h-1")} role="meter" aria-label={b.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={b.percent}>
            <div className={cn("h-full rounded-full transition-[width]", b.hot ? "bg-flare" : "bg-brand")} style={{ width: `${b.percent}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CommandChip({ command }: { command: string }) {
  return (
    <button
      type="button"
      onClick={() => void navigator.clipboard?.writeText(command).then(() => toast("Copied"), () => {})}
      aria-label={`Copy ${command}`}
      className="flex max-w-full items-center gap-2 rounded-lg bg-muted px-2.5 py-1.5 text-left font-mono text-[12px] transition-colors hover:bg-accent"
    >
      <Terminal size={13} className="shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate">{command}</span>
      <Copy size={13} className="shrink-0 text-muted-foreground" />
    </button>
  );
}

export function Section({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-3", className)}>
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-[13px] font-medium text-muted-foreground">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** "Checked 2m ago". */
export function ago(at: number | null, now: number): string {
  if (!at) return "Not checked yet";
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return "Checked just now";
  if (s < 3600) return `Checked ${Math.round(s / 60)}m ago`;
  return `Checked ${Math.round(s / 3600)}h ago`;
}
