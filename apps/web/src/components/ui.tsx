import { Check, X } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { Link } from "react-router-dom";
import type { BotStatus } from "@shipwith/core";
import { Toaster } from "@/components/ui/sonner";
import { morphSpring } from "../lib/motion";
import { FrostCloud } from "./illustrations/frost-cloud";
import { GlowCloud } from "./illustrations/glow-cloud";
import { useStore } from "../lib/store";

// ---------------------------------------------------------------- avatar & status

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
        style={{ boxShadow: "inset 0 1px 0 rgb(255 255 255 / .22), 0 0 0 1px var(--border), 0 4px 10px -4px rgb(0 0 0 / .45)" }}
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
            background: status === "waiting" ? "var(--background)" : statusColor(status),
            color: statusColor(status),
            border: status === "waiting" ? "2.5px solid var(--foreground)" : "2px solid var(--background)",
          }}
        />
      )}
    </span>
  );
}

export function statusColor(s: BotStatus): string {
  return s === "error" ? "var(--destructive)" : s === "idle" ? "var(--text-tertiary)" : "var(--foreground)";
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
      {label && <span className="text-[13px] text-muted-foreground">{label}</span>}
    </span>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="label block pl-1">{label}</span>
      {children}
      {hint && <span className="block pl-1 text-[12.5px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

/** Segmented control: a tone track with a raised thumb that slides between options. */
export function Segmented<T extends string>({ value, options, onChange, className = "" }: { value: T; options: readonly T[]; onChange: (v: T) => void; className?: string }) {
  const id = useId();
  return (
    <div role="tablist" className={`relative flex rounded-full bg-muted p-[3px] ${className}`}>
      {options.map((o) => (
        <button key={o} role="tab" aria-selected={value === o} onClick={() => onChange(o)} className={`relative z-[1] h-8 flex-1 rounded-full px-3 text-[13px] font-medium transition-colors ${value === o ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
          {value === o && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 -z-[1] rounded-full bg-background shadow-card" transition={morphSpring} />}
          {o}
        </button>
      ))}
    </div>
  );
}

type ButtonProps = { children: ReactNode; className?: string; onClick?: () => void; type?: "button" | "submit"; disabled?: boolean; shimmer?: boolean; elastic?: number; to?: string; reloadDocument?: boolean; title?: string; "aria-label"?: string };

/** A pill button, or a link styled as one when `to` is set. (Named for its old glass self.) */
export function LiquidButton({ children, className = "", onClick, type = "button", disabled, to, reloadDocument, shimmer: _shimmer, elastic: _elastic, ...rest }: ButtonProps) {
  if (to) {
    return (
      <Link to={to} reloadDocument={reloadDocument} className={`btn ${className}`} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <button type={type} disabled={disabled} onClick={onClick} className={`btn ${className}`} {...rest}>
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- toasts

/** Toasts (store.toast → Sonner), top centre. */
export function Toasts() {
  return <Toaster position="top-center" />;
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
      <div className="squircle mb-4 flex h-14 w-14 items-center justify-center rounded-[18px] bg-muted text-muted-foreground">{icon}</div>
      <h3 className="text-[17px] font-semibold">{title}</h3>
      {children && <div className="mt-1.5 max-w-sm text-[15px] text-muted-foreground">{children}</div>}
    </div>
  );
}

/** The shipwith mark's four pieces, centred on the cross (bounds x -90…156, y -79…79). */
const MARK_PATH = "M-41 -79H-4V-28A24 24 0 0 1 -28 -4H-90V-41H-41ZM4 -79H41V-41H156V-4H28A24 24 0 0 1 4 -28ZM4 28A24 24 0 0 1 28 4H156V41H41V79H4ZM-90 4H-28A24 24 0 0 1 -4 28V79H-41V41H-90Z";

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0">
      <path d="M32 0c19.6 0 25.6 1.6 28.8 4.8C64 8 64 14 64 32s0 24-3.2 27.2C57.6 62.4 51.6 64 32 64S6.4 62.4 3.2 59.2C0 56 0 50 0 32S0 8 3.2 4.8C6.4 1.6 12.4 0 32 0Z" fill="var(--foreground)" />
      {/* The shipwith mark (geometry from scripts/brand-assets.mjs), 62% of the tile wide, centred. */}
      <path transform="translate(32 32) scale(0.1613) translate(-33 0)" fill="var(--background)" d={MARK_PATH} />
    </svg>
  );
}


