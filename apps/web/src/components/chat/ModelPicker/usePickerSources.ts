// The picker's input: every connection (plus the server's shared OpenRouter key, for accounts
// still on it), each with its status and whatever of its models has loaded so far.
import { useMemo } from "react";
import { peekModels, sharedOpenRouter, useConnections, useModelsVersion, useThisRunnerId } from "../../../lib/connections";
import type { ConnectionView } from "../../../lib/api";
import { statusView } from "../../../lib/connections.logic";
import { useStore } from "../../../lib/store";
import type { PickerSource } from "./ModelPicker.logic";

/** `unusable`: why this consumer can't run on a connection at all (null: it can). */
export function usePickerSources(unusable?: (c: ConnectionView) => string | null): { sources: PickerSource[]; loaded: boolean; loading: (id: string) => boolean; failed: (id: string) => string | null } {
  const { connections, runners } = useConnections();
  const me = useStore((s) => s.me);
  const thisRunnerId = useThisRunnerId();
  const version = useModelsVersion();
  const sources = useMemo(() => {
    const list = connections ?? [];
    const shared = sharedOpenRouter(me, list);
    const now = Date.now();
    return [...(shared ? [shared] : []), ...list]
      .filter((c) => c.supported)
      .map((conn) => ({ conn, status: statusView(conn, { runners, now, thisRunnerId }), models: peekModels(conn.id).data, unusable: unusable?.(conn) ?? null }));
  }, [connections, runners, me, thisRunnerId, version, unusable]);
  return { sources, loaded: connections !== null, loading: (id) => peekModels(id).loading, failed: (id) => peekModels(id).error };
}
