// /app/bot/:id/run/:runId: one run's trace. Loads it once, then live span events from the
// realtime socket keep it growing while the run is active.
import type { RunRecord, Span } from "@shipwith/core";
import { Activity, ArrowLeft } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { TraceWaterfall, type TraceStatus } from "../components/TraceWaterfall";
import { Avatar } from "../components/ui";
import { api } from "../lib/api";
import { useStore } from "../lib/store";
import { Page, PageHeader } from "./AppPages";

const ACTIVE = new Set<RunRecord["status"]>(["queued", "running", "waiting_approval"]);

export function TracePage() {
  const { id = "", runId = "" } = useParams();
  const navigate = useNavigate();
  const bot = useStore((s) => s.bots[id]);
  const liveSpans = useStore((s) => s.spans[runId]);
  const liveRun = useStore((s) => (s.runs[id]?.id === runId ? s.runs[id] : null));
  const [loaded, setLoaded] = useState<{ run: RunRecord; spans: Span[] } | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    setLoaded(null);
    setMissing(false);
    api.trace(id, runId).then(setLoaded, () => setMissing(true));
  }, [id, runId]);

  const run = liveRun ?? loaded?.run ?? null;
  const spans = useMemo(() => {
    const byId = new Map((loaded?.spans ?? []).map((s) => [s.id, s]));
    for (const s of Object.values(liveSpans ?? {})) byId.set(s.id, s);
    return [...byId.values()];
  }, [loaded, liveSpans]);

  const active = !!run && ACTIVE.has(run.status);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [active]);

  const status: TraceStatus = active ? "live" : run?.status === "failed" ? "failed" : "done";
  const root = spans.find((s) => s.parentId === null);
  const title = (root?.input ?? "").split("\n")[0] || bot?.name || "Run";

  return (
    <div className="flex h-full flex-1 flex-col overflow-y-auto">
      <PageHeader
        title="Trace"
        sub={run ? `${bot?.name ?? "Bot"} · ${new Date(run.startedAt).toLocaleString()}` : undefined}
        icon={bot ? <Avatar emoji={bot.emoji} color={bot.color} size={40} /> : <Activity size={21} strokeWidth={2.2} />}
        actions={
          <button className="btn btn-ghost h-9 max-sm:w-9 max-sm:px-0" onClick={() => navigate(`/app/bot/${id}`)} aria-label="Back to chat">
            <ArrowLeft size={15} /> <span className="hidden sm:inline">Back to chat</span>
          </button>
        }
      />
      <Page width={1000}>
        {missing ? (
          <p className="text-[14px] text-muted">This run isn't available. Traces are kept for a bot's latest 200 runs.</p>
        ) : !loaded ? (
          <p className="text-[14px] text-muted">Loading the trace…</p>
        ) : spans.length === 0 ? (
          <p className="text-[14px] text-muted">This run finished before traces were recorded, so there's nothing to show yet. New runs get a full trace.</p>
        ) : (
          <TraceWaterfall title={title} status={status} spans={spans} now={active ? now : Date.now()} />
        )}
      </Page>
    </div>
  );
}
