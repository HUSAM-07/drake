// Live previews of dev servers on the computer (docs/plans/next-phase/04-previews.md §4). The page
// loads in an iframe on the preview origin (c-<key>-<port>.preview.shipwith.si), never on the
// app's: it runs code an agent wrote. The frame is cross-origin, so the panel can't read where the
// page navigated; back and forward walk the addresses opened from here.
import { useCallback, useEffect, useRef, useState } from "react";
import { TriangleAlert } from "@/components/icons";
import { api, type PreviewServers, type PreviewShot } from "../../lib/api";
import { DEVICES, previewLabel, recentPreviews, rememberPreview, type Device, type PreviewTarget } from "../../lib/preview";
import { toast } from "../../lib/store";
import { PreviewToolbar } from "./PreviewToolbar";
import { ScreenshotDialog } from "./ScreenshotDialog";
import { ServerCards } from "./ServerCards";

/** How often the open panel asks which ports are listening. */
const POLL_MS = 5_000;

function useServers(): PreviewServers | null {
  const [servers, setServers] = useState<PreviewServers | null>(null);
  useEffect(() => {
    let stop = false;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      api.previewServers().then(
        (s) => !stop && setServers(s),
        () => !stop && setServers((prev) => prev ?? { state: "unavailable", servers: [] }),
      );
    };
    tick();
    const t = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      stop = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return servers;
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ width: e.contentRect.width, height: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export function PreviewPanel({ className = "" }: { className?: string }) {
  const servers = useServers();
  const [recent, setRecent] = useState(recentPreviews);
  const [history, setHistory] = useState<{ stack: PreviewTarget[]; index: number }>({ stack: [], index: -1 });
  const current = history.stack[history.index] ?? null;
  const [frame, setFrame] = useState<{ src: string; nonce: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [deviceId, setDeviceId] = useState<Device["id"]>("desktop");
  const [rotated, setRotated] = useState(false);
  const [shot, setShot] = useState<PreviewShot | null>(null);
  const [shooting, setShooting] = useState(false);
  const [stageRef, stage] = useSize<HTMLDivElement>();
  const device = DEVICES.find((d) => d.id === deviceId)!;

  /** Every load gets a fresh one-minute ticket; the preview's cookie then lasts the session. */
  const load = useCallback(async (t: PreviewTarget) => {
    setLoading(true);
    try {
      const link = await api.openPreview(t.port, t.path);
      setFrame({ src: link.enterUrl, nonce: Date.now() });
      rememberPreview(t);
      setRecent(recentPreviews());
    } catch (err) {
      setLoading(false);
      toast((err as Error).message, "err");
    }
  }, []);

  const open = (t: PreviewTarget) => {
    setHistory((h) => ({ stack: [...h.stack.slice(0, h.index + 1), t], index: h.index + 1 }));
    void load(t);
  };
  const go = (delta: number) => {
    const index = history.index + delta;
    const t = history.stack[index];
    if (!t) return;
    setHistory({ ...history, index });
    void load(t);
  };
  const newTab = async () => {
    if (!current) return;
    // Opened before the await, so popup blockers see the click; no opener for the preview's code.
    const w = window.open("about:blank", "_blank");
    if (w) w.opener = null;
    try {
      const link = await api.openPreview(current.port, current.path);
      if (w) w.location.href = link.enterUrl;
      else window.open(link.enterUrl, "_blank", "noopener");
    } catch (err) {
      w?.close();
      toast((err as Error).message, "err");
    }
  };

  // A device frame at its real size, scaled down to fit the panel; Desktop fills it.
  const dims = device.width && device.height ? (rotated ? { w: device.height, h: device.width } : { w: device.width, h: device.height }) : null;
  const scale = dims && stage.width ? Math.min(1, (stage.width - 24) / dims.w, (stage.height - 24) / dims.h) : 1;

  const screenshot = async () => {
    if (!current) return;
    setShooting(true);
    try {
      const width = Math.round(dims?.w ?? Math.max(stage.width, 320));
      const height = Math.round(dims?.h ?? Math.max(stage.height, 320));
      setShot(await api.previewScreenshot({ port: current.port, path: current.path, width, height }));
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setShooting(false);
    }
  };

  const server = current ? servers?.servers.find((s) => s.port === current.port) : undefined;
  const warning = !current || !servers || servers.state !== "running" ? null : !server ? `Nothing is listening on port ${current.port}.` : !server.reachable ? `${server.process ?? "The server"} listens on 127.0.0.1 only. Restart it bound to 0.0.0.0.` : null;

  return (
    <div className={`flex min-h-0 flex-col ${className}`}>
      <PreviewToolbar
        current={current}
        canBack={history.index > 0}
        canForward={history.index < history.stack.length - 1}
        loading={loading}
        shooting={shooting}
        device={device}
        rotated={rotated}
        onBack={() => go(-1)}
        onForward={() => go(1)}
        onReload={() => current && void load(current)}
        onOpen={open}
        onNewTab={newTab}
        onDevice={(d) => {
          setDeviceId(d);
          setRotated(false);
        }}
        onRotate={() => setRotated((r) => !r)}
        onScreenshot={screenshot}
      />
      {warning && (
        <div className="flex shrink-0 items-center gap-2 border-b border-border bg-warning-subtle px-3 py-1.5 text-[12.5px]">
          <TriangleAlert size={13} weight="bold" className="shrink-0 text-warning" />
          <span className="min-w-0 truncate">{warning}</span>
        </div>
      )}
      <div ref={stageRef} className={`relative min-h-0 flex-1 overflow-hidden ${frame && dims ? "bg-muted" : ""}`}>
        {!frame || !current ? (
          <div className="absolute inset-0 overflow-y-auto">
            <ServerCards servers={servers} recent={recent} onOpen={open} />
          </div>
        ) : (
          <div className={`absolute inset-0 flex ${dims ? "items-start justify-center pt-3" : ""}`}>
            <div className={dims ? "overflow-hidden rounded-lg bg-background shadow-card" : "size-full"} style={dims ? { width: dims.w * scale, height: dims.h * scale } : undefined}>
              <iframe
                key={frame.nonce}
                src={frame.src}
                title={`Preview of ${previewLabel(current)}`}
                onLoad={() => setLoading(false)}
                // Its own origin already; the sandbox also stops it navigating the app away.
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads allow-top-navigation-by-user-activation"
                // An unstyled page gets a browser's white canvas, not the app's theme behind it.
                className="block origin-top-left border-0 bg-[Canvas] [color-scheme:light]"
                style={dims ? { width: dims.w, height: dims.h, transform: `scale(${scale})` } : { width: "100%", height: "100%" }}
              />
            </div>
          </div>
        )}
      </div>
      <ScreenshotDialog shot={shot} onClose={() => setShot(null)} />
    </div>
  );
}

export default PreviewPanel;
