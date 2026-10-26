// Magnetic Dropzone (Kobra): a drop target that leans toward the file you are carrying. While a
// file is dragged anywhere on the page, the dotted zone follows the pointer with a springy pull
// and tilt (bounded to a few pixels and degrees) and its heading moves from "Drop a file here" to
// "Almost there" (near) to "Let go to upload" (over). Dropped files are checked against `accept`
// and `maxSize`: a rejected one shakes the zone and says why, an accepted one shows as a file row
// with a remove button. Click or Enter opens the file dialog. `samples` adds demo files that can be
// dragged in with the pointer, or picked up with Space, nudged with the arrow keys, dropped with
// Enter and put back with Escape (announced politely). `animated={false}` or reduced motion keeps
// the zone still; only the text and colours change. Like Kobra's, it takes a fixed set of props.
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useAnimationControls, useMotionValue, useSpring } from "motion/react";
import { CheckCircle2, Download, File, FileCsv, FileDoc, FileImage, FilePdf, FileTxt, FileUp, FileZip, FilmStrip, WarningCircle, Waveform, X } from "@/components/icons-kobra";
import { cn, DUR, EASE, formatBytes, useControllableState, useReducedMotion } from "./_shared";

const DEFAULT_ACCEPT =
  "image/*,.pdf,.doc,.docx,.odt,.rtf,.pages,.ppt,.pptx,.key,.odp,.xls,.xlsx,.csv,.numbers,.ods,.txt,.md,.mp4,.mov,.m4v,.webm,.mkv,.avi,.mp3,.wav,.m4a,.aac,.flac,.ogg,.zip,.rar,.7z,.tar,.gz,.tgz";
const NEAR = 140; // px from the zone's edge where it starts to notice
const PULL = 12; // the farthest it leans, px
const TILT = 5; // degrees

export interface DropzoneSample {
  name: string;
  size: number;
  type?: string;
}

export interface MagneticDropzoneProps {
  accept?: string;
  /** Bytes. Defaults to 1 MB. */
  maxSize?: number;
  multiple?: boolean;
  /** Controlled list of accepted files (optional). */
  files?: File[];
  onFilesChange?: (files: File[]) => void;
  animated?: boolean;
  /** Example files to drag in (pointer or keyboard). */
  samples?: DropzoneSample[];
  /** The line under the heading. */
  hint?: string;
  disabled?: boolean;
  className?: string;
}

type Phase = "idle" | "carrying" | "near" | "over";
type Point = { x: number; y: number };

function matchesAccept(file: { name: string; type: string }, accept: string) {
  if (!accept.trim()) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return accept.split(",").some((raw) => {
    const rule = raw.trim().toLowerCase();
    if (!rule) return false;
    if (rule.startsWith(".")) return name.endsWith(rule);
    if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

/** A type tile for a file name: Phosphor glyph tinted with a chart hue. */
export function FileTypeIcon({ name, className }: { name: string; className?: string }) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const [Glyph, tint] =
    ext === "pdf"
      ? [FilePdf, "text-chart-7"]
      : ["doc", "docx", "rtf", "odt", "pages"].includes(ext)
        ? [FileDoc, "text-chart-3"]
        : ["xls", "xlsx", "csv", "numbers", "ods"].includes(ext)
          ? [FileCsv, "text-chart-2"]
          : ["png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "heic"].includes(ext)
            ? [FileImage, "text-chart-4"]
            : ["zip", "rar", "7z", "tar", "gz", "tgz"].includes(ext)
              ? [FileZip, "text-chart-5"]
              : ["mp4", "mov", "m4v", "webm", "mkv", "avi"].includes(ext)
                ? [FilmStrip, "text-chart-6"]
                : ["mp3", "wav", "m4a", "aac", "flac", "ogg"].includes(ext)
                  ? [Waveform, "text-chart-1"]
                  : ["txt", "md"].includes(ext)
                    ? [FileTxt, "text-muted-foreground"]
                    : [File, "text-muted-foreground"];
  return (
    <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-muted", tint, className)}>
      <Glyph weight="fill" className="size-4" />
    </span>
  );
}

export function MagneticDropzone({
  accept = DEFAULT_ACCEPT,
  maxSize = 1024 * 1024,
  multiple = false,
  files: filesProp,
  onFilesChange,
  animated = true,
  samples,
  hint = "Documents, media and archives",
  disabled = false,
  className,
}: MagneticDropzoneProps) {
  const reduced = useReducedMotion();
  const moving = animated && !reduced;
  const [files, setFiles] = useControllableState<File[]>({ value: filesProp, defaultValue: [], onChange: onFilesChange });
  const [point, setPoint] = useState<Point | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const [carried, setCarried] = useState<{ sample: DropzoneSample; via: "pointer" | "keyboard"; at: Point } | null>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nativeTimer = useRef<number | undefined>(undefined);
  const errorTimer = useRef<number | undefined>(undefined);
  const shake = useAnimationControls();
  const ids = useId();

  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const spring = { stiffness: 260, damping: 22, mass: 0.6 };
  const x = useSpring(mx, spring);
  const y = useSpring(my, spring);
  const rx = useSpring(0, spring);
  const ry = useSpring(0, spring);

  // Where the carried thing is relative to the zone decides the phase and the lean.
  const rect = zoneRef.current?.getBoundingClientRect();
  let phase: Phase = "idle";
  if (point && rect) {
    const dx = Math.max(rect.left - point.x, 0, point.x - rect.right);
    const dy = Math.max(rect.top - point.y, 0, point.y - rect.bottom);
    const d = Math.hypot(dx, dy);
    phase = d === 0 ? "over" : d < NEAR ? "near" : "carrying";
  }

  useEffect(() => {
    if (!moving || !point || !rect || phase === "idle" || phase === "carrying") {
      mx.set(0);
      my.set(0);
      rx.set(0);
      ry.set(0);
      return;
    }
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const nx = Math.max(-1, Math.min(1, (point.x - cx) / (rect.width / 2 + NEAR)));
    const ny = Math.max(-1, Math.min(1, (point.y - cy) / (rect.height / 2 + NEAR)));
    const strength = phase === "over" ? 1 : 0.6;
    mx.set(nx * PULL * strength);
    my.set(ny * PULL * strength);
    ry.set(nx * TILT * strength);
    rx.set(-ny * TILT * strength);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [point?.x, point?.y, phase, moving]);

  const reject = useCallback(
    (msg: string) => {
      setError(msg);
      setAnnounce(msg);
      window.clearTimeout(errorTimer.current);
      errorTimer.current = window.setTimeout(() => setError(null), 4000);
      if (moving) void shake.start({ x: [0, -9, 8, -6, 4, -2, 0], transition: { duration: 0.45, ease: "easeOut" } });
    },
    [moving, shake],
  );

  const take = useCallback(
    (incoming: File[]) => {
      if (disabled || !incoming.length) return;
      const list = multiple ? incoming : incoming.slice(0, 1);
      if (!multiple && incoming.length > 1) return reject("One file at a time, please.");
      for (const f of list) {
        if (!matchesAccept(f, accept)) return reject(`${f.name} isn't a file type this takes.`);
        if (f.size > maxSize) return reject(`${f.name} is ${formatBytes(f.size)}. The limit is ${formatBytes(maxSize)}.`);
      }
      window.clearTimeout(errorTimer.current);
      setError(null);
      setFiles((prev) => (multiple ? [...prev, ...list] : list));
      setAnnounce(`Added ${list.map((f) => f.name).join(", ")}.`);
    },
    [accept, disabled, maxSize, multiple, reject, setFiles],
  );

  // Native file drags: follow the pointer anywhere on the page while files are carried.
  useEffect(() => {
    if (disabled) return;
    const onOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      setPoint({ x: e.clientX, y: e.clientY });
      window.clearTimeout(nativeTimer.current);
      nativeTimer.current = window.setTimeout(() => setPoint(null), 160);
    };
    const end = () => {
      window.clearTimeout(nativeTimer.current);
      setPoint(null);
    };
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", end);
    window.addEventListener("dragend", end);
    return () => {
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", end);
      window.removeEventListener("dragend", end);
      window.clearTimeout(nativeTimer.current);
    };
  }, [disabled]);

  useEffect(() => () => window.clearTimeout(errorTimer.current), []);

  const sampleFile = (s: DropzoneSample) => new globalThis.File([new Uint8Array(s.size)], s.name, { type: s.type ?? "" });

  const dropSample = (s: DropzoneSample) => {
    setCarried(null);
    setPoint(null);
    take([sampleFile(s)]);
  };

  // Pointer drag of a sample: a ghost follows the pointer; letting go over the zone drops it.
  const onSamplePointerDown = (s: DropzoneSample) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || e.button !== 0) return;
    const start = { x: e.clientX, y: e.clientY };
    let dragging = false;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const p = { x: ev.clientX, y: ev.clientY };
      if (!dragging && Math.hypot(p.x - start.x, p.y - start.y) < 4) return;
      dragging = true;
      setCarried({ sample: s, via: "pointer", at: p });
      setPoint(p);
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      if (!dragging) return;
      const r = zoneRef.current?.getBoundingClientRect();
      const inside = ev.type === "pointerup" && r && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
      if (inside) dropSample(s);
      else {
        setCarried(null);
        setPoint(null);
      }
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  // Keyboard drag: Space picks up, arrows nudge, Enter drops into the zone, Escape puts it back.
  const onSampleKeyDown = (s: DropzoneSample) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const holding = carried?.via === "keyboard" && carried.sample === s;
    if (e.key === " " && !holding) {
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      const at = { x: r.left + r.width / 2, y: r.top - 24 };
      setCarried({ sample: s, via: "keyboard", at });
      setPoint(at);
      setAnnounce(`Picked up ${s.name}. Arrow keys move it, Enter drops it in the dropzone, Escape cancels.`);
      return;
    }
    if (!holding) return;
    const step = e.shiftKey ? 64 : 24;
    const nudge: Record<string, Point> = { ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step }, ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 } };
    if (nudge[e.key]) {
      e.preventDefault();
      const at = { x: carried.at.x + nudge[e.key]!.x, y: carried.at.y + nudge[e.key]!.y };
      setCarried({ ...carried, at });
      setPoint(at);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const r = zoneRef.current?.getBoundingClientRect();
      if (!r) return;
      const centre = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      setCarried({ ...carried, at: centre });
      setPoint(centre);
      window.setTimeout(() => dropSample(s), moving ? 260 : 0);
    } else if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.preventDefault();
      setCarried(null);
      setPoint(null);
      setAnnounce(`${s.name} put back.`);
    }
  };

  const heading = phase === "over" ? "Let go to upload" : phase === "near" ? "Almost there" : "Drop a file here";
  const HeadIcon = error ? WarningCircle : phase === "over" || phase === "near" ? Download : files.length ? CheckCircle2 : FileUp;
  const lit = phase === "over" || phase === "near";

  return (
    <div data-slot="magnetic-dropzone" data-animated={moving} className={cn("w-full min-w-0 space-y-5", className)}>
      <div ref={zoneRef} className="relative" style={{ perspective: 900 } as CSSProperties}>
        <motion.div animate={shake}>
          <motion.div
            data-slot="magnetic-dropzone-zone"
            data-phase={phase}
            data-invalid={error ? true : undefined}
            style={{ x, y, rotateX: rx, rotateY: ry }}
            animate={{ scale: moving && phase === "over" ? 1.015 : 1 }}
            transition={{ duration: DUR.base, ease: EASE }}
            onDragOver={(e) => {
              if (disabled || !e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
            }}
            onDrop={(e) => {
              if (disabled) return;
              e.preventDefault();
              setPoint(null);
              take(Array.from(e.dataTransfer.files));
            }}
            className={cn(
              "relative flex min-h-64 w-full flex-col items-center justify-center overflow-hidden rounded-2xl bg-card px-4 py-8 text-center transition-colors duration-200 sm:px-6",
              lit && "bg-accent",
              disabled && "opacity-45",
            )}
          >
            <span aria-hidden className={cn("k-dots pointer-events-none absolute inset-0 transition-opacity duration-200", lit ? "opacity-100" : "opacity-60")} />
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-0 rounded-[inherit] border transition-colors duration-200",
                phase === "over" ? "border-solid border-foreground/40" : "border-dashed",
                error ? "border-destructive/50" : phase === "near" ? "border-strong" : phase !== "over" && "border-border",
              )}
            />
            <input
              ref={inputRef}
              type="file"
              accept={accept}
              multiple={multiple}
              tabIndex={-1}
              className="hidden"
              onChange={(e) => {
                take(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
            <button
              type="button"
              data-slot="magnetic-dropzone-trigger"
              data-sound="open"
              disabled={disabled}
              aria-describedby={`${ids}-hint`}
              onClick={() => inputRef.current?.click()}
              className="relative flex max-w-full cursor-pointer flex-col items-center rounded-xl px-2 py-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed"
            >
              <span
                className={cn(
                  "mb-4 grid size-12 place-items-center rounded-xl bg-background k-raise transition-colors duration-200",
                  error ? "text-destructive" : lit ? "text-foreground" : "text-muted-foreground",
                )}
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={HeadIcon.displayName}
                    className="flex"
                    initial={{ opacity: 0, scale: moving ? 0.6 : 1 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: moving ? 0.6 : 1 }}
                    transition={{ duration: DUR.fast, ease: EASE }}
                  >
                    <HeadIcon className="size-5.5" />
                  </motion.span>
                </AnimatePresence>
              </span>
              <span className="grid text-base font-medium">
                {(["Drop a file here", "Almost there", "Let go to upload"] as const).map((t) => (
                  <motion.span
                    key={t}
                    aria-hidden={t !== heading}
                    className="col-start-1 row-start-1"
                    initial={false}
                    animate={t === heading ? { opacity: 1, y: 0, filter: "blur(0px)" } : { opacity: 0, y: moving ? -4 : 0, filter: moving ? "blur(3px)" : "blur(0px)" }}
                    transition={{ duration: DUR.base, ease: EASE }}
                  >
                    {t}
                  </motion.span>
                ))}
              </span>
              <span id={`${ids}-hint`} className="mt-0.5 text-xs leading-5 text-muted-foreground">
                {hint} · {formatBytes(maxSize)} limit
              </span>
            </button>

            <div role="alert" className="relative mt-3 w-full max-w-72 empty:hidden">
              {error && (
                <motion.p
                  initial={{ opacity: 0, y: moving ? 4 : 0 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-start justify-center gap-1.5 text-xs leading-5 text-destructive"
                >
                  {error}
                </motion.p>
              )}
            </div>

            <AnimatePresence initial={false}>
              {files.length > 0 && (
                <motion.ul
                  data-slot="magnetic-dropzone-files"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: DUR.base, ease: EASE }}
                  className="relative mt-4 w-full max-w-80 space-y-1.5 overflow-hidden"
                >
                  {files.map((f, i) => (
                    <li key={`${f.name}-${i}`} className="flex items-center gap-2.5 rounded-xl bg-background p-1.5 pe-1 text-start k-raise">
                      <FileTypeIcon name={f.name} />
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block truncate text-[13px] font-medium" title={f.name}>
                          {f.name}
                        </span>
                        <span className="block text-xs text-muted-foreground">{formatBytes(f.size)}</span>
                      </span>
                      <button
                        type="button"
                        data-sound="destructive"
                        aria-label={`Remove ${f.name}`}
                        onClick={() => {
                          setFiles((prev) => prev.filter((_, j) => j !== i));
                          setAnnounce(`Removed ${f.name}.`);
                        }}
                        className="grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/25"
                      >
                        <X className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      </div>

      {samples && samples.length > 0 && (
        <div role="group" aria-label="Example files" data-slot="magnetic-dropzone-samples" className="space-y-3">
          <p className="text-center text-xs text-pretty text-muted-foreground">Drag a sample into the dropzone.</p>
          <span id={`${ids}-how`} className="sr-only">
            Press Space to pick up, arrow keys to move, Enter to drop, or Escape to cancel.
          </span>
          <div className="flex flex-wrap justify-center gap-2">
            {samples.map((s) => {
              const held = carried?.sample === s;
              return (
                <button
                  key={s.name}
                  type="button"
                  data-slot="magnetic-dropzone-sample"
                  data-held={held || undefined}
                  aria-describedby={`${ids}-how`}
                  aria-pressed={held && carried?.via === "keyboard"}
                  disabled={disabled}
                  onPointerDown={onSamplePointerDown(s)}
                  onKeyDown={onSampleKeyDown(s)}
                  onBlur={() => carried?.via === "keyboard" && held && (setCarried(null), setPoint(null))}
                  className={cn(
                    "flex min-w-0 touch-none items-center gap-2.5 rounded-xl bg-card p-1.5 pe-3 text-start k-raise outline-none select-none",
                    "cursor-grab transition-opacity duration-150 focus-visible:ring-3 focus-visible:ring-ring/25 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-45",
                    held && "opacity-40",
                  )}
                >
                  <FileTypeIcon name={s.name} />
                  <span className="min-w-0 leading-tight">
                    <span className="block max-w-32 truncate text-xs font-medium" title={s.name}>
                      {s.name}
                    </span>
                    <span className="block text-xs text-muted-foreground">{formatBytes(s.size)}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {carried?.via === "keyboard" && (
            <div aria-hidden className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>Arrows move</span>
              <span>Enter drops</span>
              <span>Esc cancels</span>
            </div>
          )}
        </div>
      )}

      <div aria-live="polite" className="sr-only">
        {announce}
      </div>

      {carried &&
        typeof document !== "undefined" &&
        createPortal(
          <motion.div
            data-slot="magnetic-dropzone-ghost"
            aria-hidden
            className="pointer-events-none fixed top-0 left-0 z-50 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-xl bg-popover p-1.5 pe-3 shadow-flyout"
            initial={{ x: carried.at.x, y: carried.at.y, opacity: 0, scale: moving ? 0.9 : 1 }}
            animate={{ x: carried.at.x, y: carried.at.y, opacity: 1, scale: 1, rotate: moving ? -3 : 0 }}
            transition={carried.via === "pointer" ? { x: { duration: 0 }, y: { duration: 0 }, default: { duration: DUR.fast } } : { duration: moving ? DUR.base : 0, ease: EASE }}
          >
            <FileTypeIcon name={carried.sample.name} />
            <span className="text-xs font-medium whitespace-nowrap">{carried.sample.name}</span>
          </motion.div>,
          document.body,
        )}
    </div>
  );
}
