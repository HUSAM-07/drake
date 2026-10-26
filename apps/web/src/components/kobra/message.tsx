// Message (Kobra): one structured chat message. An avatar, the content column, a bubble, and
// the time it was sent, revealed by clicking or tapping the bubble (the avatar rides up with it).
// `align="end"` is your message: an ink pill on the right (DESIGN.md: my bubbles are primary);
// `align="start"` is theirs: a tone bubble on the left. Consecutive bubbles tighten their
// corners. Long words wrap instead of overflowing. Seven parts: MessageGroup, Message,
// MessageAvatar, MessageContent, MessageBubble, MessageTime, MessageActions.
import { createContext, forwardRef, useContext, useId, useState, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from "react";
import { cn, initials } from "./_shared";

type Align = "start" | "end";
interface Ctx {
  align: Align;
  sentAt?: ReactNode;
  revealed: boolean;
  toggle: () => void;
  timeId: string;
}
const MessageContext = createContext<Ctx | null>(null);
const useMessage = () => useContext(MessageContext);

/* ---------------------------------------------------------------- group */

export function MessageGroup({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="message-group" className={cn("flex w-full min-w-0 flex-col gap-2", className)} {...props} />;
}

/* ---------------------------------------------------------------- message */

export interface MessageProps extends HTMLAttributes<HTMLDivElement> {
  /** `end` for your own messages (right, ink), `start` for theirs. */
  align?: Align;
  /** The time it was sent; revealed when the bubble is clicked or tapped. */
  sentAt?: ReactNode;
  /** Start with the time showing. */
  defaultRevealed?: boolean;
}

export const Message = forwardRef<HTMLDivElement, MessageProps>(function Message({ className, align = "start", sentAt, defaultRevealed = false, ...props }, ref) {
  const [revealed, setRevealed] = useState(defaultRevealed);
  const timeId = useId();
  return (
    <MessageContext.Provider value={{ align, sentAt, revealed, toggle: () => setRevealed((r) => !r), timeId }}>
      <div
        ref={ref}
        data-slot="message"
        data-align={align}
        data-revealed={(revealed && sentAt != null) || undefined}
        className={cn("group/message relative flex w-full min-w-0 items-end gap-2 text-sm", align === "end" && "flex-row-reverse", className)}
        {...props}
      />
    </MessageContext.Provider>
  );
});

/* ---------------------------------------------------------------- avatar */

export interface MessageAvatarProps extends HTMLAttributes<HTMLSpanElement> {
  src?: string;
  /** Used for the alt text and the initials fallback. */
  name?: string;
}

export function MessageAvatar({ className, src, name = "", children, ...props }: MessageAvatarProps) {
  const [broken, setBroken] = useState(false);
  return (
    <span
      data-slot="message-avatar"
      className={cn(
        "relative mb-0 flex size-8 shrink-0 items-center justify-center self-end overflow-hidden rounded-full bg-muted text-xs font-medium text-muted-foreground ring-1 ring-border ring-inset",
        "transition-[margin] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        // Keep the avatar level with the bubble's foot when the time slides open under it.
        "group-data-revealed/message:mb-5",
        className,
      )}
      {...props}
    >
      {children ??
        (src && !broken ? (
          <img src={src} alt={name} className="size-full object-cover" onError={() => setBroken(true)} draggable={false} />
        ) : (
          <span aria-label={name || undefined}>{initials(name) || "?"}</span>
        ))}
    </span>
  );
}

/* ---------------------------------------------------------------- content */

export function MessageContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const ctx = useMessage();
  return (
    <div
      data-slot="message-content"
      className={cn("flex min-w-0 flex-1 flex-col gap-1", ctx?.align === "end" ? "items-end" : "items-start", className)}
      {...props}
    />
  );
}

/* ---------------------------------------------------------------- bubble */

export interface MessageBubbleProps extends Omit<ButtonHTMLAttributes<HTMLElement>, "type"> {
  /** `default` is the filled bubble; `ghost` drops the fill for long-form replies. */
  variant?: "default" | "ghost";
}

export function MessageBubble({ className, variant = "default", children, onClick, ...props }: MessageBubbleProps) {
  const ctx = useMessage();
  const align = ctx?.align ?? "start";
  const interactive = ctx?.sentAt != null;
  const cls = cn(
    "relative w-fit max-w-[85%] min-w-0 rounded-[18px] px-3.5 py-2 text-start text-sm leading-snug [overflow-wrap:anywhere] whitespace-pre-wrap [unicode-bidi:plaintext]",
    variant === "ghost"
      ? "max-w-full rounded-none bg-transparent px-0 py-0 text-foreground"
      : align === "end"
        ? "rounded-ee-md bg-primary text-primary-foreground"
        : "rounded-es-md bg-secondary text-foreground",
    // Stacked bubbles from the same side tighten the corner that touches the one above.
    variant !== "ghost" && align === "end" && "[[data-slot=message-bubble-wrap]+[data-slot=message-bubble-wrap]>&]:rounded-se-md",
    variant !== "ghost" && align === "start" && "[[data-slot=message-bubble-wrap]+[data-slot=message-bubble-wrap]>&]:rounded-ss-md",
    interactive && "cursor-pointer outline-none transition-[filter,box-shadow] duration-150 hover:brightness-[0.97] focus-visible:ring-3 focus-visible:ring-ring/25 dark:hover:brightness-110",
    className,
  );
  return (
    <div data-slot="message-bubble-wrap" className={cn("flex w-full min-w-0 flex-col", align === "end" ? "items-end" : "items-start")}>
      {interactive ? (
        <button
          type="button"
          data-slot="message-bubble"
          data-sound="tap"
          aria-expanded={ctx!.revealed}
          aria-controls={ctx!.timeId}
          className={cls}
          onClick={(e) => {
            ctx!.toggle();
            onClick?.(e);
          }}
          {...props}
        >
          {children}
        </button>
      ) : (
        <div data-slot="message-bubble" className={cls} {...(props as HTMLAttributes<HTMLDivElement>)}>
          {children}
        </div>
      )}
      {interactive && <MessageTime />}
    </div>
  );
}

/* ---------------------------------------------------------------- time */

export interface MessageTimeProps extends HTMLAttributes<HTMLDivElement> {
  /** Defaults to the message's `sentAt`. Outside a message with `sentAt`, it is always shown. */
  children?: ReactNode;
}

export function MessageTime({ className, children, ...props }: MessageTimeProps) {
  const ctx = useMessage();
  const collapsible = ctx?.sentAt != null && children === undefined;
  const open = collapsible ? ctx!.revealed : true;
  return (
    <div
      id={collapsible ? ctx!.timeId : undefined}
      data-slot="message-time"
      className={cn(
        "grid w-full transition-[grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        className,
      )}
      {...props}
    >
      <div className="min-h-0 overflow-hidden">
        <time className={cn("block px-3.5 pt-1 font-mono text-[11px] text-muted-foreground", ctx?.align === "end" && "text-end")}>{children ?? ctx?.sentAt}</time>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- actions */

export function MessageActions({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="message-actions"
      className={cn(
        "-ms-1.5 flex items-center gap-0.5 text-muted-foreground transition-opacity duration-150",
        // Shown on hover and focus; always on touch screens, which have no hover.
        "opacity-0 group-hover/message:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100",
        className,
      )}
      {...props}
    />
  );
}
