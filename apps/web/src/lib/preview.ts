// The preview panel's helpers: reading what the user types in its address bar, recent previews,
// device sizes, and handing a screenshot to the chat composer.
import { useEffect, useRef } from "react";
import type { Attachment } from "@shipwith/core";

export interface PreviewTarget {
  port: number;
  path: string;
}

/** How the panel names a preview: localhost:5173/path, never the long preview host. */
export function previewLabel(t: PreviewTarget): string {
  return `localhost:${t.port}${t.path === "/" ? "" : t.path}`;
}

/**
 * The address bar accepts `localhost:5173/x`, `http://127.0.0.1:3000`, `:8080/docs`, a bare port, or a
 * path (`/settings`) on the current port. Anything else (another site) is null.
 */
export function parseAddress(input: string, current: PreviewTarget | null): PreviewTarget | null {
  const s = input.trim();
  if (!s) return null;
  if (s.startsWith("/")) return current ? { port: current.port, path: s } : null;
  const m = /^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|0\.0\.0\.0)?:?(\d{2,5})(\/\S*)?$/i.exec(s);
  if (!m) return null;
  const port = Number(m[1]);
  if (port < 1024 || port > 65535) return null;
  return { port, path: m[2] || "/" };
}

export interface Device {
  id: "desktop" | "laptop" | "tablet" | "phone";
  label: string;
  /** null: fill the panel. */
  width: number | null;
  height: number | null;
}

export const DEVICES: Device[] = [
  { id: "desktop", label: "Desktop", width: null, height: null },
  { id: "laptop", label: "1024", width: 1024, height: 768 },
  { id: "tablet", label: "768", width: 768, height: 1024 },
  { id: "phone", label: "390", width: 390, height: 844 },
];

// ---------------------------------------------------------------- recent previews

const RECENT_KEY = "shipwith.preview.recent";

export function recentPreviews(): PreviewTarget[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as PreviewTarget[];
    return Array.isArray(list) ? list.filter((t) => typeof t?.port === "number" && typeof t?.path === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function rememberPreview(t: PreviewTarget): void {
  try {
    const rest = recentPreviews().filter((r) => r.port !== t.port || r.path !== t.path);
    localStorage.setItem(RECENT_KEY, JSON.stringify([t, ...rest].slice(0, 6)));
  } catch {
    // storage unavailable (private mode): recents just don't persist
  }
}

// ---------------------------------------------------------------- attach to chat

const queued: Attachment[] = [];
const listeners = new Set<(a: Attachment) => void>();

/**
 * Adds an attachment to the chat composer: straight in when one is open (the panel beside a
 * chat), otherwise to the next composer that opens. Returns whether a composer took it now.
 */
export function attachToChat(a: Attachment): boolean {
  if (listeners.size) {
    for (const l of listeners) l(a);
    return true;
  }
  queued.push(a);
  return false;
}

/** For the composer: receive attachments sent with attachToChat while `enabled`. */
export function useChatAttachments(enabled: boolean, onAttach: (a: Attachment) => void): void {
  const cb = useRef(onAttach);
  cb.current = onAttach;
  useEffect(() => {
    if (!enabled) return;
    const l = (a: Attachment) => cb.current(a);
    for (const a of queued.splice(0)) l(a);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, [enabled]);
}
