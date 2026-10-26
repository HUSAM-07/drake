// Video (Kobra): a player on the native <video> element. A big centre play with ±10s either side,
// a bottom bar (play/pause, mute and volume, time, speed 0.5–2×, captions, picture-in-picture,
// fullscreen) and a scrubber that shows what's buffered and the time under the pointer. A title
// overlay, an optional "Watch on YouTube" link, caption tracks, keyboard control (Space/K, J/L,
// ←/→, ↑/↓, M, F, C) and controls that hide themselves while playing. Kobra's "liquid glass"
// refracts the video through its controls; our flat system has no refraction, so
// glass="liquid" gives frosted floating controls with a light hairline, and glass="blur" a
// heavier blurred band across the bottom. Unknown props go to the <video>.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type VideoHTMLAttributes } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, ClosedCaptioning, CornersIn, CornersOut, Pause, PictureInPicture, Play, RotateCw, SkipBack10, SkipForward10, SpeakerHigh, SpeakerLow, SpeakerX } from "@/components/icons-kobra";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";
import { Spinner } from "./spinner";
import "./styles/media.css";

export type VideoGlass = "liquid" | "blur";

export interface VideoCaption {
  src: string;
  srclang: string;
  label: string;
  default?: boolean;
}

export interface VideoProps extends Omit<VideoHTMLAttributes<HTMLVideoElement>, "src" | "poster" | "title" | "controls"> {
  src: string;
  /** Shown before playback (the first frame otherwise). */
  poster?: string;
  /** An overlay label in the top corner. */
  title?: string;
  /** Adds a "Watch on YouTube" button. */
  youtubeUrl?: string;
  captions?: VideoCaption[];
  glass?: VideoGlass;
  className?: string;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function clock(s: number) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

export function Video({ src, poster, title, youtubeUrl, captions = [], glass = "liquid", className, onPlay, onPause, ...videoProps }: VideoProps) {
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const reduced = useReducedMotion();
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(!!videoProps.muted);
  const [speed, setSpeed] = useState(1);
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [cc, setCc] = useState(captions.some((c) => c.default));
  const [active, setActive] = useState(true);
  const [hasPip, setHasPip] = useState(false);
  const [barFocus, setBarFocus] = useState(false);
  const idle = useRef<number>(0);

  const v = () => video.current;

  const wake = useCallback(() => {
    setActive(true);
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => setActive(false), 2500);
  }, []);
  useEffect(() => () => window.clearTimeout(idle.current), []);

  const toggle = useCallback(() => {
    const el = v();
    if (!el) return;
    if (el.paused || el.ended) void el.play().catch(() => setFailed(true));
    else el.pause();
  }, []);
  const seekBy = (d: number) => {
    const el = v();
    if (el) el.currentTime = Math.max(0, Math.min(el.duration || 0, el.currentTime + d));
    wake();
  };
  const setVol = (n: number) => {
    const el = v();
    if (!el) return;
    el.volume = Math.max(0, Math.min(1, n));
    el.muted = el.volume === 0;
  };
  const toggleMute = () => {
    const el = v();
    if (!el) return;
    if (el.muted && el.volume === 0) el.volume = 0.6;
    el.muted = !el.muted;
  };
  const cycleSpeed = (back = false) => {
    const el = v();
    if (!el) return;
    const i = SPEEDS.indexOf(el.playbackRate);
    const next = SPEEDS[(i + (back ? -1 : 1) + SPEEDS.length) % SPEEDS.length]!;
    el.playbackRate = next;
  };
  const toggleFullscreen = async () => {
    const box = root.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null;
    const el = v() as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (box?.requestFullscreen) return void box.requestFullscreen().catch(() => {});
    if (box?.webkitRequestFullscreen) return box.webkitRequestFullscreen();
    el?.webkitEnterFullscreen?.(); // iPhone: only the video itself can go fullscreen.
  };
  const togglePip = async () => {
    const el = v();
    if (!el) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await el.requestPictureInPicture();
    } catch {
      /* refused (no gesture, or disabled) */
    }
  };
  const toggleCc = () => {
    const el = v();
    if (!el) return;
    const next = !cc;
    for (const t of Array.from(el.textTracks)) t.mode = "hidden";
    if (next && el.textTracks[0]) el.textTracks[0].mode = "showing";
    setCc(next);
  };

  useEffect(() => {
    setHasPip(typeof document !== "undefined" && "pictureInPictureEnabled" in document && document.pictureInPictureEnabled);
    const onFs = () => setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Reset when the source changes.
  useEffect(() => {
    setStarted(false);
    setFailed(false);
    setTime(0);
    setBuffered(0);
  }, [src]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (t.closest("input,textarea,[role=slider]") && e.key.startsWith("Arrow")) return;
    if (t.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
    const k = e.key.toLowerCase();
    const map: Record<string, () => void> = {
      " ": toggle,
      k: toggle,
      j: () => seekBy(-10),
      l: () => seekBy(10),
      arrowleft: () => seekBy(-5),
      arrowright: () => seekBy(5),
      arrowup: () => setVol((v()?.volume ?? 1) + 0.1),
      arrowdown: () => setVol((v()?.volume ?? 1) - 0.1),
      m: toggleMute,
      f: () => void toggleFullscreen(),
      c: () => captions.length && toggleCc(),
    };
    const fn = map[k];
    if (!fn || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    fn();
    wake();
  };

  const shown = !playing || active || !started || barFocus;
  const liquid = glass === "liquid";
  const ctl = "k-on-media flex size-9 shrink-0 items-center justify-center rounded-full outline-none transition-[background-color,transform] duration-150 k-media-hover focus-visible:outline-2 focus-visible:outline-offset-1 active:scale-95 motion-reduce:active:scale-100 [&_svg]:size-[18px]";
  const VolIcon = muted || volume === 0 ? SpeakerX : volume < 0.5 ? SpeakerLow : SpeakerHigh;

  return (
    <div
      ref={root}
      data-slot="video"
      data-glass={glass}
      data-playing={playing || undefined}
      tabIndex={0}
      role="group"
      aria-label={title ? `Video: ${title}` : "Video player"}
      aria-roledescription="video player"
      onKeyDown={onKey}
      onPointerMove={wake}
      onPointerDown={wake}
      onPointerLeave={() => playing && setActive(false)}
      className={cn(
        "group/video relative isolate aspect-video w-full overflow-hidden rounded-xl bg-muted text-sm outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/25",
        fullscreen && "rounded-none",
        playing && !shown && "cursor-none",
        className,
      )}
    >
      <video
        ref={video}
        src={src}
        poster={poster}
        playsInline
        preload="metadata"
        crossOrigin={captions.length ? "anonymous" : undefined}
        className="absolute inset-0 size-full object-contain"
        onClick={() => {
          toggle();
          wake();
        }}
        onDoubleClick={() => void toggleFullscreen()}
        onPlay={(e) => {
          setPlaying(true);
          setStarted(true);
          wake();
          onPlay?.(e);
        }}
        onPause={(e) => {
          setPlaying(false);
          setActive(true);
          onPause?.(e);
        }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration);
          setFailed(false);
        }}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onProgress={(e) => {
          const b = e.currentTarget.buffered;
          if (b.length) setBuffered(b.end(b.length - 1));
        }}
        onVolumeChange={(e) => {
          setVolume(e.currentTarget.volume);
          setMuted(e.currentTarget.muted);
        }}
        onRateChange={(e) => setSpeed(e.currentTarget.playbackRate)}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onError={() => setFailed(true)}
        onEnded={() => setActive(true)}
        {...videoProps}
      >
        {captions.map((c) => (
          <track key={c.src} kind="subtitles" src={c.src} srcLang={c.srclang} label={c.label} default={c.default} />
        ))}
      </video>

      {/* Top: title and the YouTube link. */}
      <motion.div
        aria-hidden={!shown || undefined}
        className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 sm:p-4"
        initial={false}
        animate={{ opacity: shown ? 1 : 0 }}
        transition={{ duration: DUR.base, ease: EASE }}
      >
        <div className="k-scrim-t absolute inset-x-0 top-0 -z-10 h-24" />
        {title ? <p className="k-on-media min-w-0 truncate pt-1.5 text-[15px] font-medium sm:text-base" title={title}>{title}</p> : <span />}
        {youtubeUrl && (
          <a
            href={youtubeUrl}
            target="_blank"
            rel="noreferrer"
            tabIndex={shown ? 0 : -1}
            className={cn("k-on-media pointer-events-auto inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium outline-none focus-visible:outline-2 focus-visible:outline-offset-1", liquid ? "k-media-glass" : "k-media-glass-strong", "k-media-hover")}
          >
            <Play weight="fill" className="size-3.5" />
            <span className="max-sm:hidden">Watch on YouTube</span>
            <span className="sm:hidden">YouTube</span>
            <ArrowUpRight weight="bold" className="size-3" />
          </a>
        )}
      </motion.div>

      {/* Centre: −10s, play/pause, +10s; or the spinner / the error. */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        {failed ? (
          <div className={cn("k-on-media pointer-events-auto flex flex-col items-center gap-3 rounded-2xl px-5 py-4 text-center", liquid ? "k-media-glass" : "k-media-glass-strong")} role="alert">
            <p className="text-sm">This video couldn't be played.</p>
            <button type="button" data-sound="tap" onClick={() => { setFailed(false); v()?.load(); }} className={cn(ctl, "h-8 w-auto gap-1.5 px-3 text-[13px] font-medium [&_svg]:size-3.5")}>
              <RotateCw weight="bold" /> Try again
            </button>
          </div>
        ) : waiting && playing ? (
          <span className={cn("k-on-media flex size-14 items-center justify-center rounded-full", liquid ? "k-media-glass" : "k-media-glass-strong")}>
            <Spinner size={22} label="Buffering" />
          </span>
        ) : (
          <AnimatePresence initial={false}>
            {(!playing || (active && started)) && (
              <motion.div key="centre" className="flex items-center gap-3 sm:gap-6" initial={{ opacity: 0, scale: reduced ? 1 : 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: reduced ? 1 : 0.94 }} transition={{ duration: DUR.fast, ease: EASE }}>
                <button type="button" data-sound="tap" aria-label="Back 10 seconds" onClick={() => seekBy(-10)} className={cn(ctl, "pointer-events-auto size-9 sm:size-11 [&_svg]:size-4 sm:[&_svg]:size-5", liquid ? "k-media-glass" : "k-media-glass-strong")}>
                    <SkipBack10 />
                  </button>
                <button type="button" data-sound="tap" aria-label={playing ? "Pause" : "Play"} onClick={() => { toggle(); wake(); }} className={cn(ctl, "pointer-events-auto size-12 sm:size-16 [&_svg]:size-5 sm:[&_svg]:size-7", liquid ? "k-media-glass" : "k-media-glass-strong")}>
                  {playing ? <Pause weight="fill" /> : <Play weight="fill" className="translate-x-px" />}
                </button>
                <button type="button" data-sound="tap" aria-label="Forward 10 seconds" onClick={() => seekBy(10)} className={cn(ctl, "pointer-events-auto size-9 sm:size-11 [&_svg]:size-4 sm:[&_svg]:size-5", liquid ? "k-media-glass" : "k-media-glass-strong")}>
                    <SkipForward10 />
                  </button>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>

      {/* Bottom bar. */}
      <motion.div
        data-slot="video-controls"
        aria-hidden={!shown || undefined}
        inert={!shown || undefined}
        initial={false}
        animate={{ opacity: shown ? 1 : 0, y: shown || reduced ? 0 : 6 }}
        transition={{ duration: DUR.base, ease: EASE }}
        onFocus={() => {
          setBarFocus(true);
          wake();
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setBarFocus(false);
        }}
        className="absolute inset-x-0 bottom-0"
      >
        <div className={cn("flex flex-col gap-1 px-2 pb-1.5 sm:px-3", liquid ? "k-scrim-b pt-6 sm:pt-10" : "k-media-glass-strong pt-2")}>
          <Scrubber time={time} duration={duration} buffered={buffered} onSeek={(s) => { const el = v(); if (el) el.currentTime = s; wake(); }} />
          <div className="flex items-center gap-0.5">
            <button type="button" data-sound="tap" aria-label={playing ? "Pause" : "Play"} onClick={toggle} className={ctl}>
              {playing ? <Pause weight="fill" /> : <Play weight="fill" />}
            </button>
            <div className="group/vol flex items-center">
              <button type="button" data-sound={muted ? "toggleOn" : "toggleOff"} aria-label={muted ? "Unmute" : "Mute"} aria-pressed={muted} onClick={toggleMute} className={ctl}>
                <VolIcon />
              </button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => setVol(Number(e.target.value))}
                className="h-1 w-0 cursor-pointer appearance-none rounded-full opacity-0 transition-[width,opacity,margin] duration-250 outline-none group-focus-within/vol:mx-1.5 group-focus-within/vol:w-16 group-focus-within/vol:opacity-100 group-hover/vol:mx-1.5 group-hover/vol:w-16 group-hover/vol:opacity-100 max-sm:hidden k-media-range"
                style={{ background: `linear-gradient(to right, var(--white) ${(muted ? 0 : volume) * 100}%, color-mix(in oklab, var(--white) 30%, transparent) 0)`, accentColor: "var(--white)" }}
              />
            </div>
            <span className="k-on-media ms-1.5 font-mono text-xs tabular-nums whitespace-nowrap">
              {clock(time)} <span className="k-on-media-muted">/ {clock(duration)}</span>
            </span>
            <span className="flex-1" />
            {captions.length > 0 && (
              <button type="button" data-sound={cc ? "toggleOff" : "toggleOn"} aria-label="Captions" aria-pressed={cc} onClick={toggleCc} className={cn(ctl, !cc && "[&_svg]:opacity-70")}>
                <ClosedCaptioning weight={cc ? "fill" : "regular"} />
              </button>
            )}
            <button type="button" data-sound="select" aria-label={`Playback speed ${speed}×`} title="Playback speed (shift-click to slow down)" onClick={(e) => cycleSpeed(e.shiftKey)} className={cn(ctl, "w-auto min-w-9 px-2 font-mono text-xs tabular-nums")}>
              {speed}×
            </button>
            {hasPip && (
              <button type="button" data-sound="tap" aria-label="Picture in picture" onClick={() => void togglePip()} className={cn(ctl, "max-sm:hidden")}>
                <PictureInPicture />
              </button>
            )}
            <button type="button" data-sound="tap" aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"} onClick={() => void toggleFullscreen()} className={ctl}>
              {fullscreen ? <CornersIn /> : <CornersOut />}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function Scrubber({ time, duration, buffered, onSeek }: { time: number; duration: number; buffered: number; onSeek: (s: number) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const d = duration || 0;
  const at = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width));
  };
  const shown = drag ?? (d ? time / d : 0);
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!d) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag(at(e.clientX));
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!d) return;
    const f = at(e.clientX);
    if (e.pointerType === "mouse") setHover(f);
    if (drag !== null) setDrag(f);
  };
  const onUp = () => {
    if (drag !== null) onSeek(drag * d);
    setDrag(null);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -30, PageUp: 30 }[e.key];
    if (step !== undefined) onSeek(Math.max(0, Math.min(d, time + step)));
    else if (e.key === "Home") onSeek(0);
    else if (e.key === "End") onSeek(d);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const tip = drag ?? hover;
  return (
    <div
      ref={bar}
      role="slider"
      tabIndex={0}
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(d)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={`${clock(time)} of ${clock(d)}`}
      data-sound="tick"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={() => setHover(null)}
      onKeyDown={key}
      className="group/scrub relative flex h-4 cursor-pointer touch-none items-center rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-1"
    >
      <div className="relative h-1 w-full overflow-hidden rounded-full transition-[height] duration-150 group-hover/scrub:h-1.5" style={{ background: "color-mix(in oklab, var(--white) 22%, transparent)" }}>
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${d ? (buffered / d) * 100 : 0}%`, background: "color-mix(in oklab, var(--white) 30%, transparent)" }} />
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${shown * 100}%`, background: "var(--white)" }} />
      </div>
      <span className="pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 scale-0 rounded-full transition-transform duration-150 group-hover/scrub:scale-100 group-focus-visible/scrub:scale-100" style={{ left: `${shown * 100}%`, background: "var(--white)" }} />
      {tip !== null && d > 0 && (
        <span className="k-on-media k-media-glass-strong pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums" style={{ left: `clamp(1.25rem, ${tip * 100}%, calc(100% - 1.25rem))` }}>
          {clock(tip * d)}
        </span>
      )}
    </div>
  );
}
