// The failover notice in the run status row (03-connect-ux.md §7): "Hit Claude · work's 5-hour
// limit · continued on OpenRouter · Sonnet 5.5". Names come from the account's connections and
// whatever model lists have loaded; ids stand in for anything unknown.
import { modelLabel, type Model, type ModelSelection, type RunFailure } from "@shipwith/core";
import type { ConnectionView } from "../../lib/api";
import { limitedWindows } from "../../lib/connections.logic";

export interface Failover {
  from: ModelSelection;
  to: ModelSelection | null;
  failure: RunFailure;
}

export function failoverNotice(f: Failover, conns: Pick<ConnectionView, "id" | "label" | "status">[], models: (connectionId: string) => Model[] | null): string {
  const from = conns.find((c) => c.id === f.from.connectionId);
  const fromLabel = from?.label ?? "a connection";
  const what =
    f.failure.reason === "usage_limit"
      ? `Hit ${fromLabel}'s ${(limitedWindows(from?.status)[0]?.label ?? "usage").replace(/ (window|limit)$/i, "")} limit`
      : f.failure.reason === "unauthenticated"
        ? `${fromLabel} is signed out`
        : f.failure.reason === "not_installed"
          ? `${fromLabel} isn't installed`
          : `${fromLabel} failed`;
  if (!f.to) return `${what} · no fallback left`;
  const to = conns.find((c) => c.id === f.to!.connectionId);
  const model = models(f.to.connectionId)?.find((m) => m.id === f.to!.model)?.label ?? modelLabel(f.to.model);
  return `${what} · continued on ${to?.label ?? "the next link"} · ${model}`;
}
