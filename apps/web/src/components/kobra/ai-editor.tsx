// AI Editor (Kobra): a document an agent edits alongside you. Select any passage (mouse, keyboard
// or touch) and a floating bar offers Ask AI plus two quick asks; the agent reads the selection,
// then streams a suggested rewrite into the page as a tracked change (the old words struck
// through, the new ones inserted), with Accept, Reject and Retry. Two parts: AIEditor (the
// document: `title`, the body as `children`, the agent's `answer`) and SelectionToolbar (the bar,
// usable on its own). The body is a plain-text editable field; while a suggestion is open the
// page is locked so the change can't drift. Esc backs out at any step.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Check, MagicWand, RotateCcw, Sparkle, X } from "@/components/icons-kobra";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";
import { Button } from "./button";
import { Spinner } from "./spinner";

type Phase = "idle" | "ask" | "thinking" | "streaming" | "review";
type Span = { start: number; end: number };

const STAGES = ["Reading the selection…", "Drafting a rewrite…"];

/** Character offsets of the current selection inside `root`, or null. */
function selectionIn(root: HTMLElement): Span | null {
  const sel = window.getSelection();
  if (!sel?.rangeCount || sel.isCollapsed) return null;
  const r = sel.getRangeAt(0);
  if (!root.contains(r.startContainer) || !root.contains(r.endContainer)) return null;
  const upTo = (node: Node, offset: number) => {
    const pre = document.createRange();
    pre.setStart(root, 0);
    pre.setEnd(node, offset);
    return pre.toString().length;
  };
  const start = upTo(r.startContainer, r.startOffset);
  const end = upTo(r.endContainer, r.endOffset);
  return end > start ? { start, end } : null;
}

export interface AIEditorProps {
  title?: string;
  /** The document body (plain text; blank lines separate paragraphs). */
  children: string;
  /** What the agent suggests for any selection. */
  answer: string;
  className?: string;
}

export function AIEditor({ title, children, answer, className }: AIEditorProps) {
  const [text, setText] = useState(children);
  const [docKey, setDocKey] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [span, setSpan] = useState<Span | null>(null);
  const [prompt, setPrompt] = useState("");
  const [shown, setShown] = useState(0);
  const [stage, setStage] = useState(0);
  const [anchor, setAnchor] = useState<{ x: number; top: number; bottom: number } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const prose = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const reduced = useReducedMotion();
  const words = answer.split(/(\s+)/);

  useEffect(() => setText(children), [children]);

  /** Anchor the bar to a client rect, in wrapper coordinates. */
  const anchorTo = useCallback((rect: DOMRect | null) => {
    const w = wrap.current;
    if (!w || !rect) return setAnchor(null);
    const o = w.getBoundingClientRect();
    setAnchor({ x: rect.left + rect.width / 2 - o.left, top: rect.top - o.top, bottom: rect.bottom - o.top });
  }, []);

  // While idle: follow the live selection.
  useEffect(() => {
    if (phase !== "idle") return;
    let timer = 0;
    const update = () => {
      const root = prose.current;
      const sel = window.getSelection();
      if (!root || !sel?.rangeCount || !selectionIn(root)) return setAnchor(null);
      anchorTo(sel.getRangeAt(0).getBoundingClientRect());
    };
    const onChange = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(update, 180);
    };
    document.addEventListener("selectionchange", onChange);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", onChange);
    };
  }, [phase, anchorTo]);

  // Otherwise: stay on the marked passage (it may reflow as the rewrite streams in).
  useLayoutEffect(() => {
    if (phase === "idle" || !mark.current) return;
    const place = () => mark.current && anchorTo(mark.current.getBoundingClientRect());
    place();
    const ro = new ResizeObserver(place);
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [phase, shown, anchorTo]);

  // Restore the caret after the document is rebuilt (accept / reject).
  useLayoutEffect(() => {
    const root = prose.current;
    const at = pendingCaret.current;
    if (phase !== "idle" || !root || at === null) return;
    pendingCaret.current = null;
    const node = root.firstChild;
    if (!node) return;
    const r = document.createRange();
    const pos = Math.min(at, node.textContent?.length ?? 0);
    r.setStart(node, pos);
    r.collapse(true);
    root.focus({ preventScroll: true });
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
  }, [phase, docKey]);

  // Thinking: two stages, then the answer streams word by word.
  useEffect(() => {
    if (phase !== "thinking") return;
    setStage(0);
    const a = window.setTimeout(() => setStage(1), 900);
    const b = window.setTimeout(() => {
      setShown(reduced ? words.length : 0);
      setPhase(reduced ? "review" : "streaming");
    }, 1900);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [phase, reduced, words.length]);

  useEffect(() => {
    if (phase !== "streaming") return;
    if (shown >= words.length) return setPhase("review");
    const t = window.setTimeout(() => setShown((n) => n + 1), 32);
    return () => window.clearTimeout(t);
  }, [phase, shown, words.length]);

  const ask = () => {
    const root = prose.current;
    if (!root) return;
    const s = selectionIn(root);
    if (!s) return;
    setText(root.textContent ?? text);
    setSpan(s);
    setPhase("ask");
    window.getSelection()?.removeAllRanges();
  };

  const send = (p: string) => {
    if (phase === "idle") {
      const root = prose.current;
      const s = root && selectionIn(root);
      if (!root || !s) return;
      setText(root.textContent ?? text);
      setSpan(s);
      window.getSelection()?.removeAllRanges();
    }
    setPrompt(p.trim() || "Improve the writing");
    setShown(0);
    setPhase("thinking");
  };

  const finish = (accept: boolean) => {
    if (span) {
      const next = accept ? text.slice(0, span.start) + answer + text.slice(span.end) : text;
      pendingCaret.current = accept ? span.start + answer.length : span.end;
      setText(next);
    }
    setSpan(null);
    setPrompt("");
    setAnchor(null);
    setPhase("idle");
    setDocKey((k) => k + 1);
  };

  const before = span ? text.slice(0, span.start) : "";
  const picked = span ? text.slice(span.start, span.end) : "";
  const after = span ? text.slice(span.end) : "";
  const streamed = words.slice(0, shown).join("");

  return (
    <div
      ref={wrap}
      data-slot="ai-editor"
      data-phase={phase}
      className={cn("relative w-full max-w-xl", className)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && phase !== "idle") {
          e.preventDefault();
          finish(false);
        }
      }}
    >
      {title && <h3 className="mb-3 text-display-md font-medium tracking-tight">{title}</h3>}
      {phase === "idle" ? (
        <div
          key={docKey}
          ref={prose}
          contentEditable="plaintext-only"
          suppressContentEditableWarning
          spellCheck={false}
          role="textbox"
          aria-multiline="true"
          aria-label={title ?? "Document"}
          className="rounded-md text-[15px] leading-relaxed whitespace-pre-wrap text-foreground-2 outline-none focus-visible:ring-0"
        >
          {text}
        </div>
      ) : (
        <div role="textbox" aria-multiline="true" aria-readonly="true" aria-label={title ?? "Document"} className="text-[15px] leading-relaxed whitespace-pre-wrap text-foreground-2">
          {before}
          {phase === "streaming" || phase === "review" ? (
            <span ref={mark as React.RefObject<HTMLSpanElement>}>
              <del className="text-tertiary decoration-destructive/60">{picked}</del>
              {streamed && (
                <ins className="rounded-sm bg-success-subtle text-foreground no-underline" aria-live="polite">
                  {streamed}
                </ins>
              )}
            </span>
          ) : (
            <mark ref={mark as React.RefObject<HTMLElement>} className="rounded-sm text-foreground" style={{ background: "var(--selection)" }}>
              {picked}
            </mark>
          )}
          {after}
        </div>
      )}

      <AnimatePresence>
        {anchor && (
          <SelectionToolbar
            key="bar"
            phase={phase}
            prompt={prompt}
            stage={STAGES[stage]!}
            anchor={anchor}
            container={wrap}
            onAsk={ask}
            onSend={send}
            onAccept={() => finish(true)}
            onReject={() => finish(false)}
            onRetry={() => {
              setShown(0);
              setPhase("thinking");
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

export interface SelectionToolbarProps {
  phase: Phase;
  prompt: string;
  stage: string;
  /** Where the selection sits, in the container's coordinates. */
  anchor: { x: number; top: number; bottom: number };
  container: React.RefObject<HTMLElement | null>;
  onAsk: () => void;
  onSend: (prompt: string) => void;
  onAccept: () => void;
  onReject: () => void;
  onRetry: () => void;
}

/** The floating bar: Ask AI → a question → the agent's progress → Accept / Reject / Retry. */
export function SelectionToolbar({ phase, prompt, stage, anchor, container, onAsk, onSend, onAccept, onReject, onRetry }: SelectionToolbarProps) {
  const bar = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const reduced = useReducedMotion();
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean }>({ left: 0, top: 0, below: false });
  const [value, setValue] = useState("");

  // Keep the bar inside the container; prefer above the selection, but go below on touch screens
  // (the system's own selection menu sits above) or when there's no room.
  useLayoutEffect(() => {
    const el = bar.current;
    const box = container.current;
    if (!el || !box) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const roomAbove = anchor.top + box.getBoundingClientRect().top > h + 12;
    const below = coarse || !roomAbove;
    setPos({
      left: Math.max(0, Math.min(anchor.x - w / 2, box.clientWidth - w)),
      top: below ? anchor.bottom + 8 : anchor.top - h - 8,
      below,
    });
  }, [anchor, phase, container]);

  useEffect(() => {
    if (phase === "ask") input.current?.focus({ preventScroll: true });
  }, [phase]);

  const busy = phase === "thinking" || phase === "streaming";

  return (
    <motion.div
      ref={bar}
      role="toolbar"
      aria-label="Ask AI"
      data-slot="ai-editor-toolbar"
      // Keep the document's selection when pressing the bar's buttons.
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).tagName !== "INPUT") e.preventDefault();
      }}
      className="absolute z-30 w-max max-w-full overflow-hidden rounded-2xl bg-popover text-sm text-popover-foreground shadow-flyout"
      style={{ left: pos.left, top: pos.top }}
      initial={{ opacity: 0, y: reduced ? 0 : pos.below ? -4 : 4, scale: reduced ? 1 : 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: reduced ? 1 : 0.98, transition: { duration: DUR.fast } }}
      transition={{ duration: DUR.base, ease: EASE }}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {phase === "idle" && (
          <motion.div key="idle" className="flex items-center gap-0.5 p-1" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DUR.fast }}>
            <button type="button" data-sound="open" onClick={onAsk} className="flex h-8 items-center gap-1.5 rounded-xl px-2.5 font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30">
              <Sparkle weight="fill" className="size-4 text-brand" />
              Ask AI
            </button>
            <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />
            {["Improve", "Shorten"].map((q) => (
              <button key={q} type="button" data-sound="select" onClick={() => onSend(q === "Improve" ? "Improve the writing" : "Make it shorter")} className="flex h-8 items-center rounded-xl px-2.5 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30">
                {q}
              </button>
            ))}
          </motion.div>
        )}
        {phase === "ask" && (
          <motion.form
            key="ask"
            className="flex w-[min(22rem,calc(100vw-3rem))] items-center gap-1.5 p-1 ps-3"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: DUR.fast }}
            onSubmit={(e) => {
              e.preventDefault();
              onSend(value);
            }}
          >
            <Sparkle weight="fill" className="size-4 shrink-0 text-brand" />
            <input
              ref={input}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-label="Ask about the selection"
              placeholder="Ask about the selection…"
              className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-tertiary"
            />
            <Button type="submit" size="icon-sm" aria-label="Send" className="size-8">
              <ArrowUp weight="bold" className="size-4" />
            </Button>
          </motion.form>
        )}
        {phase !== "idle" && phase !== "ask" && (
          <motion.div key="work" className="w-[min(22rem,calc(100vw-3rem))]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DUR.fast }}>
            <div className="flex items-center gap-2 border-b border-border px-3 py-2">
              <MagicWand className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate font-medium" title={prompt}>
                {prompt}
              </span>
            </div>
            <div aria-live="polite" className="flex min-h-11 items-center gap-2 px-3 py-2">
              {busy ? (
                <>
                  <Spinner size={14} className="text-running" label="Working" />
                  <span className={cn("text-[13px]", !reduced && "k-shimmer-text")}>{phase === "thinking" ? stage : "Writing the suggestion…"}</span>
                </>
              ) : (
                <>
                  <span className="me-auto min-w-0 truncate text-[13px] text-muted-foreground">Rewrite ready</span>
                  <Button size="xs" variant="ghost" onClick={onRetry} className="h-7 px-2">
                    <RotateCcw weight="bold" />
                    Retry
                  </Button>
                  <Button size="xs" variant="ghost" data-sound="close" onClick={onReject} className="h-7 px-2">
                    <X weight="bold" />
                    Reject
                  </Button>
                  <Button size="xs" data-sound="success" onClick={onAccept} className="h-7 px-2.5">
                    <Check weight="bold" />
                    Accept
                  </Button>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

