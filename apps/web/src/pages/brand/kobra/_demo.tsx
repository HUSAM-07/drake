// Building blocks for the Kobra section of /brand: each group file exports `demos`, a list of
// KobraDemo entries, and KobraSection lays them out by category.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type KobraCategory = "Free" | "Agents" | "Content" | "Feedback" | "Form controls" | "Layout" | "Navigation" | "Overlays";

export interface KobraDemo {
  /** kobra.systems/components/<slug> */
  slug: string;
  name: string;
  category: KobraCategory;
  /** Kobra's one-line description. */
  description: string;
  /** Where ours differs from the original (design system, licensing, platform). */
  differences?: string;
  /** The demo: every variant, size and state worth checking. */
  render: () => ReactNode;
}

/** A labelled cell for one variant or state. */
export function Variant({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <span className="font-mono text-[11px] tracking-wide text-tertiary uppercase">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

/** A responsive grid of Variant cells. */
export function Variants({ children, cols = 2, className }: { children: ReactNode; cols?: 1 | 2 | 3 | 4; className?: string }) {
  const grid = { 1: "", 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" }[cols];
  return <div className={cn("grid gap-6", grid, className)}>{children}</div>;
}

/** A stage that centres a single live demo, like Kobra's preview pane. */
export function Stage({ children, className, minHeight = 220 }: { children: ReactNode; className?: string; minHeight?: number }) {
  return (
    <div className={cn("flex w-full min-w-0 items-center justify-center rounded-lg bg-background p-4 sm:p-8", className)} style={{ minHeight }}>
      {children}
    </div>
  );
}

/** Mounts its children only once scrolled near, so 84 demos don't all run at once. */
export function LazyMount({ children, minHeight = 240 }: { children: ReactNode; minHeight?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || shown) return;
    if (typeof IntersectionObserver === "undefined") return setShown(true);
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setShown(true), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [shown]);
  return (
    <div ref={ref} style={shown ? undefined : { minHeight }}>
      {shown ? children : null}
    </div>
  );
}

/** Stable demo imagery: Lorem Picsum (Unsplash photos, free to use) at fixed ids. */
export function photo(id: number, w = 800, h = 600) {
  return `https://picsum.photos/id/${id}/${w}/${h}`;
}

/** A CC0 sample clip (MDN's interactive examples) for the video player. */
export const SAMPLE_VIDEO = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";
export const SAMPLE_VIDEO_POSTER = photo(106, 1280, 720);

/** People for avatars, tables and chats (fictional). */
export const PEOPLE = [
  { name: "Maya Chen", photo: photo(64, 96, 96) },
  { name: "Leo Hartman", photo: photo(91, 96, 96) },
  { name: "Priya Raman", photo: photo(65, 96, 96) },
  { name: "Tom Okafor", photo: photo(177, 96, 96) },
  { name: "Elena Rossi", photo: photo(338, 96, 96) },
  { name: "Sam Whitaker", photo: photo(1005, 96, 96) },
  { name: "Nora Lind", photo: photo(823, 96, 96) },
  { name: "Diego Alvarez", photo: photo(1012, 96, 96) },
];
