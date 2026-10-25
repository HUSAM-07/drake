// /trace-demo: the Trace Waterfall on a scripted run, replayed at 3× speed. For comparing the
// component with its design, and for showing it off (no account needed).
//   ?t=40      hold the run 40 seconds in (stills, screenshots)
//   ?theme=light|dark
import { Moon, RotateCcw, Sun } from "@/components/icons";
import { useEffect, useRef, useState } from "react";
import { TraceWaterfall } from "../components/TraceWaterfall";
import { DEMO_LENGTH, DEMO_TITLE, demoSpans } from "../lib/traceDemo";

const SPEED = 3;

const params = new URLSearchParams(location.search);
const HOLD = params.has("t") ? Math.min(DEMO_LENGTH, Number(params.get("t")) * 1000) : null;

export function TraceDemoPage() {
  const [t, setT] = useState(HOLD ?? 0);
  const [epoch, setEpoch] = useState(0);
  const origin = useRef(Date.now());
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme !== "light");

  useEffect(() => {
    const th = params.get("theme");
    if (th === "light" || th === "dark") document.documentElement.dataset.theme = th;
  }, []);

  useEffect(() => {
    if (HOLD !== null && epoch === 0) return;
    const start = performance.now();
    let frame = 0;
    const tick = (nowMs: number) => {
      const next = Math.min(DEMO_LENGTH, (nowMs - start) * SPEED);
      setT(next);
      if (next < DEMO_LENGTH) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [epoch]);

  const theme = (d: boolean) => {
    setDark(d);
    document.documentElement.dataset.theme = d ? "dark" : "light";
  };

  const live = t < DEMO_LENGTH;
  return (
    <div className="flex min-h-full items-start justify-center bg-[color-mix(in_oklab,var(--background)_85%,#1b1b1e)] px-4 pt-[calc(env(safe-area-inset-top)+4.5rem)] pb-10 sm:py-16">
      <div className="w-full max-w-[900px]">
        <TraceWaterfall title={DEMO_TITLE} status={live ? "live" : "done"} spans={demoSpans(t, origin.current)} now={origin.current + t} />
      </div>
      <div className="fixed top-[calc(env(safe-area-inset-top)+1rem)] right-4 flex gap-2 sm:flex-col">
        <button className="btn btn-glass btn-icon h-9 w-9" aria-label="Replay" onClick={() => setEpoch((e) => e + 1)}>
          <RotateCcw size={15} />
        </button>
        <button className={`btn btn-icon h-9 w-9 ${dark ? "btn-ghost" : "btn-glass"}`} aria-label="Light theme" onClick={() => theme(false)}>
          <Sun size={15} />
        </button>
        <button className={`btn btn-icon h-9 w-9 ${dark ? "btn-glass" : "btn-ghost"}`} aria-label="Dark theme" onClick={() => theme(true)}>
          <Moon size={15} />
        </button>
      </div>
    </div>
  );
}
