// /context-demo: the Context Map on three scripted agents, filling up over ~30s.
//   ?t=20       hold the clock 20 seconds in
//   ?agent=scout | support
//   ?theme=light|dark
import { Moon, RotateCcw, Sun } from "@/components/icons";
import { useEffect, useState } from "react";
import { ContextMap } from "../components/ContextMap";
import { DEMO_AGENTS, demoContext } from "../lib/contextDemo";

const params = new URLSearchParams(location.search);
const HOLD = params.has("t") ? Number(params.get("t")) : null;
const LENGTH = 30;

export function ContextDemoPage() {
  const [agent, setAgent] = useState(params.get("agent") ?? "checkout");
  const [t, setT] = useState(HOLD ?? 0);
  const [epoch, setEpoch] = useState(0);
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme !== "light");

  useEffect(() => {
    const th = params.get("theme");
    if (th === "light" || th === "dark") {
      document.documentElement.dataset.theme = th;
      setDark(th === "dark");
    }
  }, []);

  useEffect(() => {
    if (HOLD !== null && epoch === 0) return;
    const start = performance.now();
    const timer = setInterval(() => {
      const next = Math.min(LENGTH, (performance.now() - start) / 1000);
      setT(next);
      if (next >= LENGTH) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [epoch]);

  const theme = (d: boolean) => {
    setDark(d);
    document.documentElement.dataset.theme = d ? "dark" : "light";
  };

  return (
    <div className="flex min-h-full w-full items-start justify-center bg-[var(--background)] px-4 pt-[calc(env(safe-area-inset-top)+4.5rem)] pb-10 sm:py-16">
      <div className="w-full max-w-[900px]">
        <ContextMap data={demoContext(agent, t)} agents={DEMO_AGENTS} agentId={agent} onSelectAgent={setAgent} />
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
