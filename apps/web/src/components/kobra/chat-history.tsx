// Chat History (Kobra): a chat transcript whose composer carries a "Your messages" button. It
// gathers every message you sent into one right-aligned column over the blurred transcript; pick
// one and the column closes and the transcript scrolls to that message, which glows briefly.
// Esc closes it, arrows move between messages, and the button turns into an X while it is open.
// Two parts: ChatHistory (the transcript, with the composer as children) and ChatHistoryTrigger
// (the button, placed anywhere inside the composer). Assistant replies carry Copy, Good / Bad
// response and Regenerate.
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, History, RefreshCw, ThumbsDown, ThumbsUp, X } from "@/components/icons-kobra";
import { cn, copyText, DUR, EASE, renderElement, useControllableState, useReducedMotion, type RenderProp } from "./_shared";

export interface ChatHistoryMessage {
  id?: string;
  role: "user" | "assistant";
  content: ReactNode;
  /** Plain text for Copy and for the history column when `content` isn't a string. */
  text?: string;
}

export type ChatHistoryAction = "copy" | "like" | "dislike" | "retry";

interface Ctx {
  open: boolean;
  setOpen: (v: boolean) => void;
  count: number;
  listId: string;
  triggerRef: React.MutableRefObject<HTMLButtonElement | null>;
}
const HistoryContext = createContext<Ctx | null>(null);

export interface ChatHistoryProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  messages: ChatHistoryMessage[];
  /** The composer, holding a ChatHistoryTrigger. */
  children?: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Reply actions (copy runs itself; this reports it too). */
  onAction?: (action: ChatHistoryAction, message: ChatHistoryMessage, index: number) => void;
}

const textOf = (m: ChatHistoryMessage) => m.text ?? (typeof m.content === "string" ? m.content : "");

export function ChatHistory({ messages, children, open: openProp, defaultOpen = false, onOpenChange, onAction, className, ...props }: ChatHistoryProps) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useControllableState({ value: openProp, defaultValue: defaultOpen, onChange: onOpenChange });
  const scroller = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const bubbleRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const [flash, setFlash] = useState<number | null>(null);
  const listId = useId();
  const asked = messages.map((m, i) => ({ m, i })).filter((x) => x.m.role === "user");

  // Start at the latest message.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  // Focus the latest question when the column opens.
  useEffect(() => {
    if (open) requestAnimationFrame(() => itemRefs.current[asked.length - 1]?.focus({ preventScroll: true }));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (flash === null) return;
    const id = window.setTimeout(() => setFlash(null), 1400);
    return () => window.clearTimeout(id);
  }, [flash]);

  const close = useCallback(
    (returnFocus = true) => {
      setOpen(false);
      if (returnFocus) triggerRef.current?.focus();
    },
    [setOpen],
  );

  const jump = (index: number) => {
    setOpen(false);
    requestAnimationFrame(() => {
      const el = bubbleRefs.current.get(index);
      const sc = scroller.current;
      if (!el || !sc) return;
      sc.scrollTo({ top: Math.max(0, el.offsetTop - 24), behavior: reduced ? "auto" : "smooth" });
      el.focus({ preventScroll: true });
      setFlash(index);
    });
  };

  const onListKey = (e: KeyboardEvent) => {
    const items = itemRefs.current.filter(Boolean) as HTMLButtonElement[];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const go = (n: number) => {
      e.preventDefault();
      items[Math.max(0, Math.min(items.length - 1, n))]?.focus();
    };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(items.length - 1);
  };

  return (
    <HistoryContext.Provider value={{ open, setOpen, count: asked.length, listId, triggerRef }}>
      <div
        data-slot="chat-history"
        data-history={open ? "open" : "closed"}
        className={cn("group/history relative isolate flex h-full min-h-0 w-full flex-col", className)}
        onKeyDown={(e) => {
          if (open && e.key === "Escape") {
            e.preventDefault();
            close();
          }
        }}
        {...props}
      >
        <div className="relative min-h-0 flex-1">
          <div
            ref={scroller}
            data-slot="chat-history-transcript"
            inert={open || undefined}
            className={cn(
              "absolute inset-0 overflow-y-auto overscroll-contain transition-[opacity,filter] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
              open && "opacity-40 motion-safe:blur-[6px]",
            )}
          >
            <div className="relative mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pt-6 pb-4">
              {messages.length === 0 && <p className="py-16 text-center text-sm text-muted-foreground">No messages yet. Ask anything to start.</p>}
              {messages.map((m, i) =>
                m.role === "user" ? (
                  <div
                    key={m.id ?? i}
                    ref={(el) => {
                      if (el) bubbleRefs.current.set(i, el);
                      else bubbleRefs.current.delete(i);
                    }}
                    tabIndex={-1}
                    data-slot="chat-history-message"
                    className={cn(
                      "max-w-[80%] self-end rounded-[18px] bg-primary px-3.5 py-2 text-sm leading-snug wrap-break-word text-primary-foreground outline-none",
                      "transition-[opacity,box-shadow] duration-300",
                      open && "opacity-0",
                      flash === i && "ring-4 ring-brand/30",
                    )}
                  >
                    {m.content}
                  </div>
                ) : (
                  <Reply key={m.id ?? i} message={m} onAction={(a) => onAction?.(a, m, i)} />
                ),
              )}
            </div>
          </div>

          <AnimatePresence>
            {open && (
              <motion.div
                key="history"
                data-slot="chat-history-list"
                className="absolute inset-0 z-10 overflow-y-auto overscroll-contain"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: DUR.base, ease: EASE }}
                onClick={(e) => e.target === e.currentTarget && close(false)}
              >
                <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-end px-4 py-4" onClick={(e) => e.target === e.currentTarget && close(false)}>
                  <p className="mb-2 self-end text-xs text-muted-foreground" id={`${listId}-label`}>
                    Your messages · {asked.length}
                  </p>
                  <ul id={listId} aria-labelledby={`${listId}-label`} className="flex flex-col items-end gap-2" onKeyDown={onListKey}>
                    {asked.map(({ m, i }, k) => (
                      <motion.li
                        key={m.id ?? i}
                        className="flex max-w-[85%] justify-end"
                        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                        transition={{ duration: DUR.slow, ease: EASE, delay: reduced ? 0 : Math.min(0.3, (asked.length - 1 - k) * 0.035) }}
                      >
                        <button
                          ref={(el) => {
                            itemRefs.current[k] = el;
                          }}
                          type="button"
                          data-sound="select"
                          onClick={() => jump(i)}
                          className="line-clamp-3 rounded-[18px] bg-primary px-3.5 py-2 text-start text-sm leading-snug wrap-break-word text-primary-foreground outline-none transition-[background-color,box-shadow] duration-150 hover:bg-primary-hover focus-visible:ring-3 focus-visible:ring-ring/40"
                        >
                          {textOf(m) || m.content}
                        </button>
                      </motion.li>
                    ))}
                  </ul>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {children && (
          <div data-slot="chat-history-composer" className="relative z-20 shrink-0 px-3 pb-3">
            {children}
          </div>
        )}
      </div>
    </HistoryContext.Provider>
  );
}

function Reply({ message, onAction }: { message: ChatHistoryMessage; onAction: (a: ChatHistoryAction) => void }) {
  const body = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const [vote, setVote] = useState<"like" | "dislike" | null>(null);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(id);
  }, [copied]);
  const btn =
    "grid size-7 place-items-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <div data-slot="chat-history-reply" className="flex flex-col gap-2 text-sm leading-6 text-foreground">
      <div ref={body} className="flex flex-col gap-3 [&_code]:rounded-md [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.8125rem] [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1.5 [&_ul]:ps-5">
        {typeof message.content === "string" ? <p>{message.content}</p> : message.content}
      </div>
      <div className="-ms-1.5 flex items-center gap-0.5">
        <button
          type="button"
          data-sound="copy"
          aria-label={copied ? "Copied" : "Copy"}
          className={btn}
          onClick={async () => {
            const ok = await copyText(message.text ?? body.current?.innerText ?? "");
            if (ok) setCopied(true);
            onAction("copy");
          }}
        >
          {copied ? <Check size={15} className="text-success" /> : <Copy size={15} />}
        </button>
        <button type="button" data-sound="tap" aria-label="Good response" aria-pressed={vote === "like"} className={btn} onClick={() => (setVote((v) => (v === "like" ? null : "like")), onAction("like"))}>
          <ThumbsUp size={15} weight={vote === "like" ? "fill" : "regular"} className={vote === "like" ? "text-foreground" : undefined} />
        </button>
        <button type="button" data-sound="tap" aria-label="Bad response" aria-pressed={vote === "dislike"} className={btn} onClick={() => (setVote((v) => (v === "dislike" ? null : "dislike")), onAction("dislike"))}>
          <ThumbsDown size={15} weight={vote === "dislike" ? "fill" : "regular"} className={vote === "dislike" ? "text-foreground" : undefined} />
        </button>
        <button type="button" data-sound="tap" aria-label="Regenerate" className={btn} onClick={() => onAction("retry")}>
          <RefreshCw size={15} />
        </button>
      </div>
    </div>
  );
}

export interface ChatHistoryTriggerProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  render?: RenderProp;
}

/** The composer's history button: opens and closes the column of your messages. */
export const ChatHistoryTrigger = forwardRef<HTMLButtonElement, ChatHistoryTriggerProps>(function ChatHistoryTrigger({ className, render, onClick, disabled, ...props }, ref) {
  const ctx = useContext(HistoryContext);
  const reduced = useReducedMotion();
  if (!ctx) throw new Error("ChatHistoryTrigger must be inside ChatHistory");
  const { open, setOpen, count, listId, triggerRef } = ctx;
  const icon = { initial: reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6, rotate: -45 }, animate: { opacity: 1, scale: 1, rotate: 0 }, exit: reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6, rotate: 45 }, transition: { duration: DUR.fast, ease: EASE } };
  return renderElement(render, "button", {
    ref: (el: HTMLButtonElement | null) => {
      triggerRef.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    },
    type: "button",
    "data-slot": "chat-history-trigger",
    "data-sound": open ? "close" : "open",
    "aria-label": open ? "Close your messages" : "Your messages",
    "aria-expanded": open,
    "aria-controls": open ? listId : undefined,
    title: "Your messages",
    disabled: disabled || count === 0,
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(e);
      if (!e.defaultPrevented) setOpen(!open);
    },
    className: cn(
      "relative inline-grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-[color,background-color] duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-40 aria-expanded:bg-accent aria-expanded:text-foreground",
      className,
    ),
    ...props,
    children: (
      <AnimatePresence initial={false} mode="popLayout">
        {open ? (
          <motion.span key="x" className="grid place-items-center" {...icon}>
            <X size={18} />
          </motion.span>
        ) : (
          <motion.span key="h" className="grid place-items-center" {...icon}>
            <History size={18} />
          </motion.span>
        )}
      </AnimatePresence>
    ),
  });
});
