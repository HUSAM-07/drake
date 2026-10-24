import { marked } from "marked";
import { Check, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { Link } from "react-router-dom";
import { Button as AriaButton, Dialog, Modal as AriaModal, ModalOverlay, Switch as AriaSwitch } from "react-aria-components";
import type { BotStatus } from "@shipwith/core";
import { installSpecular, morphSpring, useElastic } from "../lib/liquid";
import { FrostCloud } from "./illustrations/frost-cloud";
import { GlowCloud } from "./illustrations/glow-cloud";
import { useStore } from "../lib/store";

// ---------------------------------------------------------------- markdown (sanitised)

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

marked.use({
  gfm: true,
  breaks: true,
  renderer: {
    // Bot output is untrusted: never pass raw HTML through.
    html({ text }) {
      return escapeHtml(text);
    },
    link({ href, title, tokens }) {
      const safe = /^(https?:|mailto:|\/|#)/i.test(href) ? href : "#";
      const label = this.parser.parseInline(tokens);
      return `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer"${title ? ` title="${escapeHtml(title)}"` : ""}>${label}</a>`;
    },
    image({ href, text }) {
      const safe = /^https?:/i.test(href) ? href : "";
      return safe ? `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">🖼 ${escapeHtml(text || "image")}</a>` : escapeHtml(text);
    },
  },
});

export function Markdown({ text, className = "" }: { text: string; className?: string }) {
  const html = useMemo(() => marked.parse(text, { async: false }) as string, [text]);
  return <div className={`prose-shipwith ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

// ---------------------------------------------------------------- avatar & status

/** A monochrome app-icon squircle: graphite body, glass highlight, greyscale glyph. */
/** Which of the four cloud characters a bot gets: fixed by its emoji and colour, so it never changes. */
function cloudLook(seed: string): { kind: "glow" | "frost"; color: "blue" | "orange" } {
  // FNV-1a plus a final mix, read from the high bits: similar emoji still land on different looks.
  let h = 0x811c9dc5;
  for (const ch of seed) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 12;
  const look = (h >>> 16) & 3;
  return { kind: look & 1 ? "frost" : "glow", color: look & 2 ? "orange" : "blue" };
}

/**
 * A bot's avatar: its cloud character on a sky, in the squircle. Small avatars (lists, chat rows)
 * are drawn still; large ones float, blink and follow the pointer.
 */
export function Avatar({ emoji, color, size = 28, status }: { emoji: string; color?: string; size?: number; status?: BotStatus }) {
  const look = cloudLook(`${emoji}|${color ?? ""}`);
  const Cloud = look.kind === "frost" ? FrostCloud : GlowCloud;
  const alive = size >= 64;
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <span
        className="avatar-shape inline-flex h-full w-full items-center justify-center overflow-hidden"
        style={{ boxShadow: "inset 0 1px 0 rgb(255 255 255 / .22), 0 0 0 1px var(--line), 0 4px 10px -4px rgb(0 0 0 / .45)" }}
      >
        {/* Zoomed in so the cloud fills its sky and the eyes read even at 16px. */}
        <span aria-hidden className="block h-full w-full" style={{ transform: "scale(1.5) translateY(1%)" }}>
          <Cloud color={look.color} still={!alive} followPointer={alive} label="" />
        </span>
      </span>
      {status && status !== "idle" && (
        <span
          className={`absolute rounded-full ${status === "working" ? "orb-pulse" : ""}`}
          style={{
            right: -2,
            bottom: -2,
            width: Math.max(9, size * 0.32),
            height: Math.max(9, size * 0.32),
            background: status === "waiting" ? "var(--bg)" : statusColor(status),
            color: statusColor(status),
            border: status === "waiting" ? "2.5px solid var(--text)" : "2px solid var(--bg)",
          }}
        />
      )}
    </span>
  );
}

export function statusColor(s: BotStatus): string {
  return s === "error" ? "var(--err)" : s === "idle" ? "var(--g-700)" : "var(--text)";
}

export function statusLabel(s: BotStatus): string {
  return s === "working" ? "Working" : s === "waiting" ? "Needs your approval" : s === "error" ? "Last run failed" : "Idle";
}

/** iMessage typing bubble. */
export function Thinking({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="bubble-them inline-flex h-9 items-center px-3.5" aria-hidden>
        <span className="thinking">
          <span />
          <span />
          <span />
        </span>
      </span>
      {label && <span className="text-[13px] text-muted">{label}</span>}
    </span>
  );
}

// ---------------------------------------------------------------- sheet (React Aria modal, glass that materializes)

export function Modal({ open, onClose, title, children, width = 520 }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: number }) {
  return (
    <ModalOverlay
      isOpen={open}
      onOpenChange={(o) => !o && onClose()}
      isDismissable
      className={({ isEntering, isExiting }) =>
        `fixed inset-0 z-50 flex items-start justify-center bg-black/45 p-4 pt-[9vh] transition-opacity duration-300 ${isEntering ? "opacity-0" : ""} ${isExiting ? "opacity-0" : ""}`
      }
    >
      <AriaModal
        className={({ isEntering, isExiting }) =>
          `glass glass-strong w-full overflow-hidden rounded-[var(--radius-2xl)] transition-[transform,opacity,filter] duration-500 ease-[var(--ease-bounce)] ${isEntering || isExiting ? "translate-y-2 scale-[0.9] opacity-0 blur-md" : ""}`
        }
        style={{ maxWidth: width }}
      >
        <Dialog aria-label={title} className="outline-none">
          <div className="relative flex items-center justify-between px-6 pt-5 pb-2">
            <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
            <AriaButton className="btn btn-outline btn-icon h-8 w-8" onPress={onClose} aria-label="Close">
              <X size={16} strokeWidth={2.4} />
            </AriaButton>
          </div>
          <div className="relative max-h-[72vh] overflow-y-auto px-6 pt-2 pb-6">{children}</div>
        </Dialog>
      </AriaModal>
    </ModalOverlay>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="label block pl-1">{label}</span>
      {children}
      {hint && <span className="block pl-1 text-[12.5px] text-muted">{hint}</span>}
    </label>
  );
}

/** iOS switch (React Aria), monochrome: the track fills with the accent, the knob inverts. */
export function Toggle({ checked, onChange, label, ariaLabel }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; ariaLabel?: string }) {
  return (
    <AriaSwitch isSelected={checked} onChange={onChange} className="group inline-flex cursor-pointer items-center gap-3 text-[15px]" aria-label={ariaLabel}>
      <span className="relative h-[31px] w-[51px] shrink-0 rounded-full bg-surface-3 shadow-[inset_0_0_0_1px_var(--line)] transition-colors duration-300 group-data-[selected]:bg-accent">
        <span className="absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgb(0_0_0/0.25),0_3px_1px_rgb(0_0_0/0.06)] transition-[transform,width,background] duration-[450ms] ease-[var(--ease-bounce)] group-data-[pressed]:w-[33px] group-data-[selected]:translate-x-[20px] group-data-[selected]:bg-[var(--bg)] group-data-[selected]:group-data-[pressed]:translate-x-[14px]" />
      </span>
      {label && <span>{label}</span>}
    </AriaSwitch>
  );
}

/** Segmented control: the thumb is a drop of glass that morphs between options. */
export function Segmented<T extends string>({ value, options, onChange, className = "" }: { value: T; options: readonly T[]; onChange: (v: T) => void; className?: string }) {
  const id = useId();
  return (
    <div role="tablist" className={`relative flex rounded-full bg-surface-2 p-[3px] shadow-[inset_0_0_0_1px_var(--line)] ${className}`}>
      {options.map((o) => (
        <button key={o} role="tab" aria-selected={value === o} onClick={() => onChange(o)} className={`relative z-[1] h-8 flex-1 rounded-full px-3 text-[13px] font-medium transition-colors ${value === o ? "text-text" : "text-muted hover:text-text-2"}`}>
          {value === o && (
            <motion.span
              layoutId={`seg-${id}`}
              className="absolute inset-0 -z-[1] rounded-full bg-[var(--g-100)] shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_0_0_1px_var(--line-2),0_4px_12px_-4px_rgb(0_0_0/0.5)] dark:bg-[var(--g-500)]"
              transition={morphSpring}
            />
          )}
          {o}
        </button>
      ))}
    </div>
  );
}

type LiquidProps = { children: ReactNode; className?: string; onClick?: () => void; type?: "button" | "submit"; disabled?: boolean; shimmer?: boolean; elastic?: number; to?: string; reloadDocument?: boolean; title?: string; "aria-label"?: string };

const MotionLink = motion.create(Link);

/** Liquid glass control: magnetic + stretchy near the pointer, jelly squash on press. */
export function LiquidButton({ children, className = "", onClick, type = "button", disabled, shimmer, elastic = 0.22, to, ...rest }: LiquidProps) {
  const ref = useRef<HTMLElement>(null);
  const e = useElastic(ref, elastic);
  const common = {
    style: { x: e.x, y: e.y, scaleX: e.scaleX, scaleY: e.scaleY },
    onPointerDown: e.press,
    className: `btn ${shimmer ? "shimmer" : ""} ${className}`,
    ...rest,
  };
  const inner = <span className="relative z-[2] inline-flex items-center gap-[inherit]">{children}</span>;
  if (to) {
    return (
      <MotionLink ref={ref as RefObject<HTMLAnchorElement>} to={to} {...common}>
        {inner}
      </MotionLink>
    );
  }
  return (
    <motion.button ref={ref as RefObject<HTMLButtonElement>} type={type} disabled={disabled} onClick={onClick} {...common}>
      {inner}
    </motion.button>
  );
}

// ---------------------------------------------------------------- toasts (Dynamic Island)

/** Toasts grow out of a Dynamic Island capsule: a dot that morphs into a pill. */
export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, width: 36, scale: 0.7, filter: "blur(4px)" }}
            animate={{ opacity: 1, width: "auto", scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, width: 36, scale: 0.7, filter: "blur(4px)" }}
            transition={morphSpring}
            className="pointer-events-auto flex h-10 max-w-[min(92vw,420px)] items-center overflow-hidden rounded-full bg-black text-[13.5px] font-medium text-white shadow-[0_0_0_1px_rgb(255_255_255/0.14),0_14px_36px_-10px_rgb(0_0_0/0.6)]"
          >
            <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.12 }} className="flex items-center gap-2.5 py-2 pr-4 pl-2 whitespace-nowrap">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: t.tone === "err" ? "var(--err)" : "#fff", color: t.tone === "err" ? "#fff" : "#000" }}>
                {t.tone === "err" ? <X size={13} strokeWidth={3} /> : <Check size={13} strokeWidth={3} />}
              </span>
              <span className="truncate">{t.text}</span>
            </motion.span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function timeAgo(at: number): string {
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 45) return "now";
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.round(s / 86400)}d`;
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function clock(at: number): string {
  return new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="squircle mb-4 flex h-14 w-14 items-center justify-center rounded-[18px] bg-surface-2 text-muted">{icon}</div>
      <h3 className="text-[17px] font-semibold">{title}</h3>
      {children && <div className="mt-1.5 max-w-sm text-[15px] text-muted">{children}</div>}
    </div>
  );
}

/** shipwith app icon: a lowercase "s" on a monochrome squircle with a glass highlight (inverts with the theme). */
/** The shipwith mark's four pieces, centred on the cross (bounds x -90…156, y -79…79). */
const MARK_PATH = "M-41 -79H-4V-28A24 24 0 0 1 -28 -4H-90V-41H-41ZM4 -79H41V-41H156V-4H28A24 24 0 0 1 4 -28ZM4 28A24 24 0 0 1 28 4H156V41H41V79H4ZM-90 4H-28A24 24 0 0 1 -4 28V79H-41V41H-90Z";

export function Logo({ size = 26 }: { size?: number }) {
  const gid = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0">
      <defs>
        <linearGradient id={`${gid}h`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".45" />
          <stop offset=".55" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M32 0c19.6 0 25.6 1.6 28.8 4.8C64 8 64 14 64 32s0 24-3.2 27.2C57.6 62.4 51.6 64 32 64S6.4 62.4 3.2 59.2C0 56 0 50 0 32S0 8 3.2 4.8C6.4 1.6 12.4 0 32 0Z" fill="var(--text)" />
      <path d="M32 0c19.6 0 25.6 1.6 28.8 4.8C64 8 64 14 64 32H0C0 14 0 8 3.2 4.8 6.4 1.6 12.4 0 32 0Z" fill={`url(#${gid}h)`} />
      {/* The shipwith mark (geometry from scripts/brand-assets.mjs), 62% of the tile wide, centred. */}
      <path transform="translate(32 32) scale(0.1613) translate(-33 0)" fill="var(--bg)" d={MARK_PATH} />
    </svg>
  );
}

/**
 * SVG filter for Liquid Glass lensing. Chromium can apply url() filters inside
 * backdrop-filter; elsewhere `.lens` falls back to plain frosted glass.
 * The displacement map is neutral grey in the middle and ramps at the edges, so
 * only the rim refracts, like a thick slab of glass.
 */
export function GlassDefs() {
  useEffect(() => {
    const ua = navigator.userAgent;
    const chromium = /Chrome\//.test(ua) && !/Edg\/|OPR\//.test(ua) ? true : /Edg\//.test(ua);
    const reduced = matchMedia("(prefers-reduced-transparency: reduce)").matches;
    if (chromium && !reduced) document.documentElement.dataset.refract = "1";
    return installSpecular();
  }, []);
  const map = `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><defs><linearGradient id='x'><stop offset='0' stop-color='#000'/><stop offset='1' stop-color='#f00'/></linearGradient><linearGradient id='y' x2='0' y2='1'><stop offset='0' stop-color='#000'/><stop offset='1' stop-color='#0f0'/></linearGradient><filter id='b'><feGaussianBlur stdDeviation='14'/></filter></defs><rect width='200' height='200' fill='url(#x)'/><rect width='200' height='200' fill='url(#y)' style='mix-blend-mode:screen'/><rect x='26' y='26' width='148' height='148' rx='40' fill='#808000' filter='url(#b)'/></svg>`,
  )}`;
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <filter id="shipwith-lens" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feImage href={map} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="map" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale="38" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}

// Brand marks (simple-icons, CC0) — lucide no longer ships brand icons.
export function SlackIcon({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zm10.122 2.521a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zm-1.268 0a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.165 0a2.528 2.528 0 0 1 2.523 2.522v6.312zm-2.523 10.122a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.165 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zm0-1.268a2.527 2.527 0 0 1-2.52-2.523 2.526 2.526 0 0 1 2.52-2.52h6.313A2.527 2.527 0 0 1 24 15.165a2.528 2.528 0 0 1-2.522 2.523h-6.313z" />
    </svg>
  );
}

export function AppleLogo({ size = 19, className = "-mt-[3px]" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden className={className}>
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

export function GoogleLogo({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden className={className}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function GithubIcon({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}
