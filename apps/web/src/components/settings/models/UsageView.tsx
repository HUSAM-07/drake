// Settings → Models → Usage (03-connect-ux.md §1): each connection's limits as its vendor reports
// them (a plan's 5-hour and weekly windows, an OpenRouter key's budget), so a limit is never a
// surprise. What a run cost is on its trace.
import { useConnections, useThisRunnerId } from "../../../lib/connections";
import { hostLabel, usageBars, vendorLabel } from "../../../lib/connections.logic";
import { ConnectionTile } from "../../connect/ConnectionMark";
import { UsageBars } from "./parts";

export function UsageView() {
  const { connections, runners } = useConnections();
  const thisRunnerId = useThisRunnerId();
  const now = Date.now();
  if (!connections) return <div className="h-40 animate-pulse rounded-2xl bg-card" />;
  const live = connections.filter((c) => !c.disabled);
  if (!live.length) return <p className="text-[13.5px] text-muted-foreground">Connect a model to see its limits here.</p>;
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-muted-foreground">Limits as each vendor reports them. Plans refresh after a turn runs; keys when you check them. What each run cost is on its trace.</p>
      <ul className="space-y-2">
        {live.map((c) => {
          const bars = usageBars(c.status);
          const why = c.status?.usage?.unavailable?.message;
          return (
            <li key={c.id} className="space-y-3 rounded-2xl bg-card p-4">
              <div className="flex items-center gap-3">
                <ConnectionTile driverId={c.driverId} color={c.color} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium">{c.label}</p>
                  <p className="truncate text-[12.5px] text-muted-foreground">{hostLabel(c, runners, thisRunnerId)}</p>
                </div>
              </div>
              {bars.length ? (
                <UsageBars bars={bars} now={now} detailed />
              ) : (
                <p className="text-[12.5px] text-muted-foreground">{why ?? (c.family === "api" ? `Billed by ${vendorLabel(c)} on your key.` : "No limits reported yet. They appear after its next turn.")}</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
