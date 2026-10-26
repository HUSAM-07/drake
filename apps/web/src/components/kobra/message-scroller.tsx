// Message Scroller (Kobra): conversation scrolling with edge controls. The viewport sticks to
// the bottom as messages arrive, unless the reader has scrolled up to read, in which case new
// messages are counted instead and a "N new" pill appears at the bottom edge to jump back. A
// "back to top" pill appears at the top edge while scrolling up. The edges fade so text doesn't
// stop at a hard line. MessageScrollerActions is the row under an assistant reply: copy, like,
// dislike and retry. Six parts: MessageScroller, MessageScrollerViewport,
// MessageScrollerContent, MessageScrollerItem, MessageScrollerButton, MessageScrollerActions.
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
  type UIEvent,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, ArrowUp, Check, Copy, RefreshCw, ThumbsDown, ThumbsUp } from "@/components/icons-kobra";
import { cn, copyText, DUR, EASE, useReducedMotion } from "./_shared";

const EDGE = 32;

interface Ctx {
  viewport: React.RefObject<HTMLDivElement | null>;
  atTop: boolean;
  atBottom: boolean;
  goingUp: boolean;
  unseen: number;
  ready: boolean;
  scrollToEnd: (smooth?: boolean) => void;
  scrollToStart: () => void;
  onItemAdded: () => void;
  onScroll: (e: UIEvent<HTMLDivElement>) => void;
  onUserIntent: () => void;
  onContentResize: () => void;
}
const ScrollerContext = createContext<Ctx | null>(null);
function useScroller(part: string) {
  const ctx = useContext(ScrollerContext);
  if (!ctx) throw new Error(`${part} must be inside <MessageScroller>`);
  return ctx;
}

/* ---------------------------------------------------------------- root */

export interface MessageScrollerProps extends HTMLAttributes<HTMLDivElement> {
  /** Follow new messages while the reader is at the bottom (default true). */
  stickToBottom?: boolean;
}

export const MessageScroller = forwardRef<HTMLDivElement, MessageScrollerProps>(function MessageScroller({ className, stickToBottom = true, ...props }, ref) {
  const reduced = useReducedMotion();
  const viewport = useRef<HTMLDivElement>(null);
  const [atTop, setAtTop] = useState(true);
  const [atBottom, setAtBottom] = useState(true);
  const [goingUp, setGoingUp] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const [ready, setReady] = useState(false);
  // Whether we should follow new content. Only the reader's own scrolling changes it, never ours.
  const stick = useRef(true);
  const programmatic = useRef(false);
  const lastTop = useRef(0);

  const measure = useCallback(() => {
    const el = viewport.current;
    if (!el) return { top: true, bottom: true };
    const top = el.scrollTop <= EDGE;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight <= EDGE;
    setAtTop(top);
    setAtBottom(bottom);
    return { top, bottom };
  }, []);

  const scrollToEnd = useCallback(
    (smooth = true) => {
      const el = viewport.current;
      if (!el) return;
      stick.current = true;
      programmatic.current = true;
      setUnseen(0);
      el.scrollTo({ top: el.scrollHeight, behavior: smooth && !reduced ? "smooth" : "auto" });
    },
    [reduced],
  );

  const scrollToStart = useCallback(() => {
    const el = viewport.current;
    if (!el) return;
    stick.current = false;
    programmatic.current = true;
    el.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  }, [reduced]);

  const onScroll = useCallback(() => {
    const el = viewport.current;
    if (!el) return;
    const { bottom } = measure();
    setGoingUp(el.scrollTop < lastTop.current - 1);
    lastTop.current = el.scrollTop;
    if (bottom) {
      programmatic.current = false;
      stick.current = true;
      setUnseen(0);
    } else if (!programmatic.current) {
      stick.current = false;
    }
  }, [measure]);

  const onUserIntent = useCallback(() => {
    programmatic.current = false;
  }, []);

  const onContentResize = useCallback(() => {
    if (stickToBottom && stick.current) scrollToEnd(ready);
    else measure();
  }, [stickToBottom, scrollToEnd, ready, measure]);

  const onItemAdded = useCallback(() => {
    if (!ready) return;
    if (!stick.current || !stickToBottom) setUnseen((u) => u + 1);
  }, [ready, stickToBottom]);

  useLayoutEffect(() => {
    const el = viewport.current;
    if (el) el.scrollTop = el.scrollHeight;
    measure();
    setReady(true);
  }, [measure]);

  const value = useMemo<Ctx>(
    () => ({ viewport, atTop, atBottom, goingUp, unseen, ready, scrollToEnd, scrollToStart, onItemAdded, onScroll, onUserIntent, onContentResize }),
    [atTop, atBottom, goingUp, unseen, ready, scrollToEnd, scrollToStart, onItemAdded, onScroll, onUserIntent, onContentResize],
  );

  return (
    <ScrollerContext.Provider value={value}>
      <div ref={ref} data-slot="message-scroller" className={cn("group/message-scroller relative flex min-h-0 flex-col overflow-hidden", className)} {...props} />
    </ScrollerContext.Provider>
  );
});

/* ---------------------------------------------------------------- viewport */

export interface MessageScrollerViewportProps extends HTMLAttributes<HTMLDivElement> {
  /** Names the conversation for screen readers. */
  "aria-label"?: string;
}

export function MessageScrollerViewport({ className, style, onScroll, onWheel, onTouchStart, onKeyDown, onPointerDown, ...props }: MessageScrollerViewportProps) {
  const ctx = useScroller("MessageScrollerViewport");
  const fade = 28;
  const mask = `linear-gradient(to bottom, ${ctx.atTop ? "var(--foreground)" : "transparent"} 0, var(--foreground) ${fade}px, var(--foreground) calc(100% - ${fade}px), ${ctx.atBottom ? "var(--foreground)" : "transparent"} 100%)`;
  return (
    <div
      ref={ctx.viewport}
      data-slot="message-scroller-viewport"
      role="log"
      aria-live="polite"
      aria-label={props["aria-label"] ?? "Conversation"}
      tabIndex={0}
      onScroll={(e) => {
        ctx.onScroll(e);
        onScroll?.(e);
      }}
      onWheel={(e) => {
        ctx.onUserIntent();
        onWheel?.(e);
      }}
      onTouchStart={(e) => {
        ctx.onUserIntent();
        onTouchStart?.(e);
      }}
      onPointerDown={(e) => {
        ctx.onUserIntent();
        onPointerDown?.(e);
      }}
      onKeyDown={(e) => {
        ctx.onUserIntent();
        onKeyDown?.(e);
      }}
      className={cn("min-h-0 w-full flex-1 overflow-y-auto overscroll-contain outline-none [scrollbar-gutter:stable] focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:ring-inset", className)}
      style={{ maskImage: mask, WebkitMaskImage: mask, ...style }}
      {...props}
    />
  );
}

/* ---------------------------------------------------------------- content */

export function MessageScrollerContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const ctx = useScroller("MessageScrollerContent");
  const ref = useRef<HTMLDivElement>(null);
  const resize = useRef(ctx.onContentResize);
  resize.current = ctx.onContentResize;
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => resize.current());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return <div ref={ref} data-slot="message-scroller-content" className={cn("flex min-h-full flex-col justify-end gap-4 p-4", className)} {...props} />;
}

/* ---------------------------------------------------------------- item */

export function MessageScrollerItem({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  const ctx = useScroller("MessageScrollerItem");
  const reduced = useReducedMotion();
  // Animate only the items that arrive after the first paint.
  const [fresh] = useState(() => ctx.ready);
  const added = useRef(ctx.onItemAdded);
  useEffect(() => {
    added.current();
  }, []);
  return (
    <motion.div
      data-slot="message-scroller-item"
      initial={fresh ? (reduced ? { opacity: 0 } : { opacity: 0, y: 8 }) : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DUR.base, ease: EASE }}
      className={cn("flex min-w-0 shrink-0 flex-col", className)}
      {...(props as object)}
    >
      {children}
    </motion.div>
  );
}

/* ---------------------------------------------------------------- edge button */

export interface MessageScrollerButtonProps {
  /** `end` jumps to the newest message (bottom edge); `start` back to the first (top edge). */
  direction?: "end" | "start";
  className?: string;
  children?: ReactNode;
}

export function MessageScrollerButton({ direction = "end", className, children }: MessageScrollerButtonProps) {
  const ctx = useScroller("MessageScrollerButton");
  const reduced = useReducedMotion();
  const end = direction === "end";
  const visible = end ? !ctx.atBottom : !ctx.atTop && ctx.goingUp;
  const count = end ? ctx.unseen : 0;
  const label = end ? (count ? `${count} new message${count === 1 ? "" : "s"}` : "Scroll to bottom") : "Back to top";
  const Icon = end ? ArrowDown : ArrowUp;
  return (
    <div className={cn("pointer-events-none absolute inset-x-0 z-10 flex justify-center", end ? "bottom-3" : "top-3")}>
      <AnimatePresence>
        {visible && (
          <motion.button
            type="button"
            data-slot="message-scroller-button"
            data-direction={direction}
            data-sound="tap"
            aria-label={label}
            title={label}
            onClick={() => (end ? ctx.scrollToEnd() : ctx.scrollToStart())}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: end ? 8 : -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: end ? 8 : -8, scale: 0.96 }}
            transition={{ duration: DUR.base, ease: EASE }}
            className={cn(
              "pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-full bg-popover text-xs font-medium text-foreground shadow-flyout k-raise outline-none",
              "transition-colors duration-150 hover:bg-elevated focus-visible:ring-3 focus-visible:ring-ring/25 [&_svg]:size-3.5",
              count || children || !end ? "px-3" : "w-8 justify-center",
              className,
            )}
          >
            <Icon weight="bold" />
            {children ?? (count ? <span className="tabular-nums">{count} new</span> : !end ? <span>Top</span> : null)}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------------------------------------------------------------- reply actions */

function ActionButton({ label, pressed, onClick, children, sound = "tap" }: { label: string; pressed?: boolean; onClick?: () => void; children: ReactNode; sound?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      data-sound={sound}
      onClick={onClick}
      className={cn(
        "grid size-7 place-items-center rounded-md text-muted-foreground transition-colors duration-150 outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 [&_svg]:size-4",
        pressed && "text-foreground",
      )}
    >
      {children}
    </button>
  );
}

export interface MessageScrollerActionsProps {
  /** Text the copy button copies. */
  text?: string;
  /** Likes and dislikes, if you track them. */
  feedback?: "up" | "down" | null;
  onFeedbackChange?: (value: "up" | "down" | null) => void;
  onRetry?: () => void;
  className?: string;
  children?: ReactNode;
}

export function MessageScrollerActions({ text, feedback, onFeedbackChange, onRetry, className, children }: MessageScrollerActionsProps) {
  const reduced = useReducedMotion();
  const [own, setOwn] = useState<"up" | "down" | null>(null);
  const value = feedback !== undefined ? feedback : own;
  const set = (v: "up" | "down") => {
    const next = value === v ? null : v;
    setOwn(next);
    onFeedbackChange?.(next);
  };
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <div data-slot="message-scroller-actions" className={cn("-ms-1.5 mt-1 flex items-center gap-0.5", className)}>
      {text !== undefined && (
        <ActionButton
          label={copied ? "Copied" : "Copy"}
          sound="copy"
          onClick={async () => {
            if (await copyText(text)) {
              setCopied(true);
              window.clearTimeout(timer.current);
              timer.current = window.setTimeout(() => setCopied(false), 2000);
            }
          }}
        >
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={copied ? "y" : "n"}
              className={cn("grid place-items-center", copied && "text-success")}
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
              transition={{ duration: DUR.fast, ease: EASE }}
            >
              {copied ? <Check weight="bold" /> : <Copy />}
            </motion.span>
          </AnimatePresence>
        </ActionButton>
      )}
      <ActionButton label="Good reply" pressed={value === "up"} onClick={() => set("up")} sound={value === "up" ? "toggleOff" : "toggleOn"}>
        <ThumbsUp weight={value === "up" ? "fill" : "regular"} />
      </ActionButton>
      <ActionButton label="Bad reply" pressed={value === "down"} onClick={() => set("down")} sound={value === "down" ? "toggleOff" : "toggleOn"}>
        <ThumbsDown weight={value === "down" ? "fill" : "regular"} />
      </ActionButton>
      {onRetry && (
        <ActionButton label="Retry" onClick={onRetry}>
          <RefreshCw />
        </ActionButton>
      )}
      {children}
    </div>
  );
}
