// Skeleton (Kobra): a placeholder shown while content loads. Skeleton is a shimmering block
// (`.k-shimmer`, still under reduced motion) you size with classes; SkeletonText, SkeletonAvatar
// and SkeletonCard are the common shapes. SkeletonReveal stacks a skeleton over the real content
// and cross-fades between them when `loading` flips, so the layout never jumps; the hidden layer
// is inert and the region reports aria-busy while it loads.
import type { HTMLAttributes, ReactNode } from "react";
import { motion } from "motion/react";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="skeleton" aria-hidden className={cn("k-shimmer rounded-md", className)} {...props} />;
}

/** Lines of text; the last one is shorter, like a paragraph's ragged end. */
export function SkeletonText({ lines = 3, className, lineClassName }: { lines?: number; className?: string; lineClassName?: string }) {
  return (
    <div data-slot="skeleton-text" aria-hidden className={cn("flex w-full flex-col gap-2", className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn("h-3", i === lines - 1 && lines > 1 ? "w-3/5" : "w-full", lineClassName)} />
      ))}
    </div>
  );
}

const AVATAR = { sm: "size-6", md: "size-8", lg: "size-10", xl: "size-12" } as const;

export function SkeletonAvatar({ size = "lg", className }: { size?: keyof typeof AVATAR; className?: string }) {
  return <Skeleton className={cn("shrink-0 rounded-full", AVATAR[size], className)} />;
}

/** A media card: image, title and two lines. */
export function SkeletonCard({ className, media = true }: { className?: string; media?: boolean }) {
  return (
    <div data-slot="skeleton-card" aria-hidden className={cn("flex w-full flex-col gap-3 rounded-xl border border-border-faint bg-card p-3", className)}>
      {media && <Skeleton className="aspect-[16/9] w-full rounded-lg" />}
      <Skeleton className="h-3.5 w-2/3" />
      <SkeletonText lines={2} />
    </div>
  );
}

export interface SkeletonRevealProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  loading: boolean;
  /** The placeholder; draw it the same size as the content. */
  skeleton: ReactNode;
  children: ReactNode;
}

/** Skeleton and content share one grid cell and cross-fade, so nothing shifts on reveal. */
export function SkeletonReveal({ loading, skeleton, children, className, ...props }: SkeletonRevealProps) {
  const reduced = useReducedMotion();
  const t = { duration: DUR.slow, ease: EASE };
  const hidden = reduced ? { opacity: 0 } : { opacity: 0, filter: "blur(4px)", scale: 0.99 };
  const shown = reduced ? { opacity: 1 } : { opacity: 1, filter: "blur(0px)", scale: 1 };
  return (
    <div data-slot="skeleton-reveal" data-state={loading ? "loading" : "loaded"} aria-busy={loading} className={cn("grid", className)} {...props}>
      <motion.div className="min-w-0 [grid-area:1/1]" initial={false} animate={loading ? shown : hidden} transition={t} aria-hidden inert={!loading}>
        {skeleton}
      </motion.div>
      <motion.div className="min-w-0 [grid-area:1/1]" initial={false} animate={loading ? hidden : shown} transition={t} aria-hidden={loading || undefined} inert={loading}>
        {children}
      </motion.div>
    </div>
  );
}
