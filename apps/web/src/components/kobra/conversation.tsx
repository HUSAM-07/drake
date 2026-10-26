// Conversation (Kobra): messages from both sides of a chat, in our chat style: theirs on the left in
// tone, yours on the right in ink. Four parts: Conversation (the column), ConversationBubble (one
// message; `align` start/end, `variant`, and `sentAt`, a time revealed on click, tap, Enter or
// Space), ConversationContent (the bubble face; `render` swaps it for a button or link) and
// ConversationReactions (a pinned reaction chip). Consecutive bubbles from one side group tightly,
// and only the last of a run keeps the tail corner. ConversationTyping is the "…" bubble.
import { useState, type HTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { motion } from "motion/react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn, renderElement, useReducedMotion, type RenderProp } from "./_shared";

export function Conversation({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="conversation"
      role="log"
      className={cn(
        "flex min-w-0 flex-col gap-0.5",
        // A change of speaker opens a little more room.
        "[&>[data-align=end]+[data-align=start]]:mt-3 [&>[data-align=start]+[data-align=end]]:mt-3",
        className,
      )}
      {...props}
    />
  );
}

const bubbleVariants = cva("group/bubble relative flex w-fit max-w-[80%] min-w-0 flex-col data-[align=end]:self-end data-[variant=ghost]:max-w-full", {
  variants: {
    variant: {
      default: "*:data-[slot=conversation-content]:bg-primary *:data-[slot=conversation-content]:text-primary-foreground",
      secondary: "*:data-[slot=conversation-content]:bg-secondary *:data-[slot=conversation-content]:text-secondary-foreground",
      muted: "*:data-[slot=conversation-content]:bg-muted *:data-[slot=conversation-content]:text-foreground",
      tinted: "*:data-[slot=conversation-content]:bg-info-subtle *:data-[slot=conversation-content]:text-foreground",
      outline: "*:data-[slot=conversation-content]:border-border *:data-[slot=conversation-content]:bg-background",
      ghost: "*:data-[slot=conversation-content]:rounded-none! *:data-[slot=conversation-content]:bg-transparent *:data-[slot=conversation-content]:px-0",
      destructive: "*:data-[slot=conversation-content]:bg-destructive-subtle *:data-[slot=conversation-content]:text-destructive",
    },
  },
});

export type BubbleVariant = NonNullable<VariantProps<typeof bubbleVariants>["variant"]>;

export interface ConversationBubbleProps extends HTMLAttributes<HTMLDivElement> {
  /** start = theirs (left), end = yours (right). */
  align?: "start" | "end";
  /** Defaults to ink for yours and tone for theirs. */
  variant?: BubbleVariant;
  /** Shown under the bubble once it's clicked or tapped. */
  sentAt?: ReactNode;
}

export function ConversationBubble({ align = "start", variant, sentAt, className, children, onClick, onKeyDown, ...props }: ConversationBubbleProps) {
  const [revealed, setRevealed] = useState(false);
  const v = variant ?? (align === "end" ? "default" : "secondary");
  const toggle = () => setRevealed((r) => !r);
  return (
    <div
      data-slot="conversation-bubble"
      data-align={align}
      data-variant={v}
      data-revealed={(sentAt && revealed) || undefined}
      tabIndex={sentAt ? 0 : undefined}
      role={sentAt ? "button" : undefined}
      aria-expanded={sentAt ? revealed : undefined}
      className={cn(bubbleVariants({ variant: v }), sentAt && "cursor-pointer rounded-[18px] outline-none focus-visible:ring-3 focus-visible:ring-ring/25", className)}
      onClick={(e) => {
        onClick?.(e);
        if (!sentAt || (e.target as Element).closest("a,button,[role=button]")) return;
        toggle();
      }}
      onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
        onKeyDown?.(e);
        if (!sentAt || e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        toggle();
      }}
      {...props}
    >
      {children}
      {sentAt ? (
        <div data-slot="conversation-time" className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-data-revealed/bubble:grid-rows-[1fr] motion-reduce:transition-none">
          <div className="min-h-0 overflow-hidden">
            <time className="block px-3.5 pt-1 pb-0.5 font-mono text-[11px] text-tertiary group-data-[align=end]/bubble:text-end">{sentAt}</time>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export interface ConversationContentProps extends HTMLAttributes<HTMLDivElement> {
  render?: RenderProp;
}

/** The bubble face. Corners: the last of a run keeps the tail; joined sides tighten. */
export function ConversationContent({ className, render, ...props }: ConversationContentProps) {
  return renderElement(render, "div", {
    "data-slot": "conversation-content",
    className: cn(
      "relative w-fit max-w-full min-w-0 rounded-[18px] border border-transparent px-3.5 py-2 text-sm leading-snug break-words [unicode-bidi:plaintext] group-data-[align=end]/bubble:self-end",
      "[button]:text-start [button,a]:outline-none [button,a]:transition-[box-shadow,filter] [button,a]:hover:brightness-95 [button,a]:focus-visible:ring-3 [button,a]:focus-visible:ring-ring/25",
      // The tail: the corner nearest the speaker, on the last bubble of a run.
      "group-data-[align=end]/bubble:rounded-ee-[4px] group-data-[align=start]/bubble:rounded-es-[4px]",
      // Not the last: the corner joins the next bubble instead.
      "[[data-align=end]:has(+[data-align=end])>&]:rounded-ee-lg [[data-align=start]:has(+[data-align=start])>&]:rounded-es-lg",
      // Not the first: the top corner joins the one above.
      "[[data-align=end]+[data-align=end]>&]:rounded-se-lg [[data-align=start]+[data-align=start]>&]:rounded-ss-lg",
      className,
    ),
    ...props,
  });
}

export interface ConversationReactionsProps extends HTMLAttributes<HTMLDivElement> {
  side?: "top" | "bottom";
  align?: "start" | "end";
}

export function ConversationReactions({ side = "bottom", align = "end", className, ...props }: ConversationReactionsProps) {
  return (
    <div
      data-slot="conversation-reactions"
      data-side={side}
      data-align={align}
      className={cn(
        "absolute z-[1] flex w-fit items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[13px] ring-3 ring-card",
        side === "top" ? "top-0 -translate-y-3/4" : "bottom-0 translate-y-3/4",
        align === "start" ? "start-3" : "end-3",
        className,
      )}
      {...props}
    />
  );
}

/** Three dots in a tone bubble while the other side is writing. */
export function ConversationTyping({ className, label = "Typing", ...props }: HTMLAttributes<HTMLDivElement> & { label?: string }) {
  const reduced = useReducedMotion();
  return (
    <ConversationBubble align="start" className={className} {...props}>
      <ConversationContent role="status" aria-label={label} className="flex h-9 items-center gap-1 px-4">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="size-1.5 rounded-full bg-muted-foreground"
            animate={reduced ? { opacity: 0.7 } : { y: [0, -3, 0], opacity: [0.45, 1, 0.45] }}
            transition={reduced ? { duration: 0 } : { duration: 0.9, repeat: Infinity, delay: i * 0.15, ease: "easeInOut" }}
          />
        ))}
      </ConversationContent>
    </ConversationBubble>
  );
}
