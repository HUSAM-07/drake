// Streaming Text (Kobra): a reply arriving a word at a time. Words fade and un-blur in, tinted
// for a moment so the newest ones read as a soft gradient tail; an "Answering" shimmer with a
// small spinner sits above while it streams. `children` is the reply so far (a string that may
// keep growing, as tokens do): blank lines split paragraphs, "## " starts a heading, "- " a list
// item, ``` fences a code block, **bold** and `code` work inline, and [^key] drops an inline
// citation chip from `sources`. The full text is laid out invisibly underneath so the block
// never jumps as words land. Under reduced motion the words still arrive, without blur or tint.
import "./styles/streaming-text.css";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check } from "@/components/icons-kobra";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";
import { Spinner } from "./spinner";
import { InlineCitations, type CitationSource } from "./inline-citations";

type Tok = { kind: "word"; text: string; bold?: boolean; code?: boolean; space: boolean } | { kind: "cite"; key: string; space: false };
type Block =
  | { type: "heading"; toks: Tok[] }
  | { type: "p"; toks: Tok[] }
  | { type: "list"; items: Tok[][] }
  | { type: "code"; lang: string; text: string };

const INLINE = /\*\*([^*]+)\*\*|`([^`]+)`|\[\^([\w-]+)\]|(\s+)|([^\s*`[]+|[*`[])/g;

function inline(text: string): Tok[] {
  const out: Tok[] = [];
  let space = false;
  for (const m of text.matchAll(INLINE)) {
    if (m[1] !== undefined) {
      m[1].split(/\s+/).filter(Boolean).forEach((w, i) => out.push({ kind: "word", text: w, bold: true, space: i === 0 ? space : true }));
      space = false;
    } else if (m[2] !== undefined) {
      out.push({ kind: "word", text: m[2], code: true, space });
      space = false;
    } else if (m[3] !== undefined) {
      out.push({ kind: "cite", key: m[3], space: false });
      space = false;
    } else if (m[4] !== undefined) {
      space = out.length > 0;
    } else if (m[5] !== undefined) {
      const prev = out[out.length - 1];
      if (prev && prev.kind === "word" && !space && !prev.bold && !prev.code) prev.text += m[5];
      else out.push({ kind: "word", text: m[5], space });
      space = false;
    }
  }
  return out;
}

function parse(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  let para: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "p", toks: inline(para.join(" ")) });
    if (list.length) blocks.push({ type: "list", items: list.map(inline) });
    para = [];
    list = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = line.match(/^```\s*([\w-]*)/);
    if (fence) {
      flush();
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.startsWith("```")) body.push(lines[i++]!);
      blocks.push({ type: "code", lang: fence[1] || "text", text: body.join("\n") });
      continue;
    }
    if (!line.trim()) flush();
    else if (/^#{1,6}\s/.test(line)) {
      flush();
      blocks.push({ type: "heading", toks: inline(line.replace(/^#+\s/, "")) });
    } else if (/^\s*[-*]\s/.test(line)) {
      if (para.length) flush();
      list.push(line.replace(/^\s*[-*]\s/, ""));
    } else {
      if (list.length) flush();
      para.push(line.trim());
    }
  }
  flush();
  return blocks;
}

function count(blocks: Block[]) {
  return blocks.reduce((n, b) => n + (b.type === "list" ? b.items.reduce((m, it) => m + it.length, 0) : b.type === "code" ? 1 : b.toks.length), 0);
}

export interface StreamingTextProps {
  /** The reply so far. It may grow while streaming; a different string starts over. */
  children: string;
  /** Milliseconds per word. */
  wordMs?: number;
  /** Citation chips for [^key] markers. */
  sources?: Record<string, CitationSource[]>;
  /** Keep the "Answering" state after catching up, while more text is on its way. */
  streaming?: boolean;
  /** Show the status line above the reply. */
  label?: boolean;
  /** Called once every word has landed (and `streaming` is off). */
  onDone?: () => void;
  className?: string;
}

export function StreamingText({ children, wordMs = 16, sources, streaming = false, label = true, onDone, className }: StreamingTextProps) {
  const reduced = useReducedMotion();
  const blocks = useMemo(() => parse(children), [children]);
  const total = useMemo(() => count(blocks), [blocks]);
  const [revealed, setRevealed] = useState(0);
  const prevText = useRef(children);

  // A string that isn't a continuation of the last one starts the reveal over.
  useEffect(() => {
    if (!children.startsWith(prevText.current)) setRevealed(0);
    prevText.current = children;
  }, [children]);

  useEffect(() => {
    if (revealed >= total) return;
    let raf = 0;
    let last = performance.now();
    let carry = 0;
    const tick = (now: number) => {
      carry += now - last;
      last = now;
      const add = Math.floor(carry / Math.max(1, wordMs));
      if (add > 0) {
        carry -= add * wordMs;
        setRevealed((r) => Math.min(total, r + add));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [revealed >= total, total, wordMs]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = revealed >= total && !streaming;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    if (done && total > 0) doneRef.current?.();
  }, [done, total]);

  const style = { "--k-word-dur": `${Math.min(800, Math.max(280, wordMs * 18))}ms` } as CSSProperties;

  return (
    <div data-slot="streaming-text" data-state={done ? "done" : "streaming"} className={cn("flex w-full min-w-0 flex-col items-start gap-3", className)} style={style}>
      {label && (
        <div data-slot="streaming-text-status" className="grid h-6 items-center text-sm text-muted-foreground">
          <AnimatePresence initial={false} mode="popLayout">
            {done ? (
              <motion.span
                key="done"
                className="flex items-center gap-1.5 [grid-area:1/1]"
                initial={{ opacity: 0, filter: reduced ? "blur(0px)" : "blur(3px)" }}
                animate={{ opacity: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0 }}
                transition={{ duration: DUR.base, ease: EASE }}
              >
                <Check size={14} weight="bold" className="text-success" />
                Answered
              </motion.span>
            ) : (
              <motion.span
                key="streaming"
                className="flex items-center gap-1.5 [grid-area:1/1]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, filter: reduced ? "blur(0px)" : "blur(3px)" }}
                transition={{ duration: DUR.base, ease: EASE }}
              >
                <Spinner size={14} label="Answering" />
                <span className="k-shimmer-text" aria-hidden>
                  Answering
                </span>
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      )}
      {total === 0 ? (
        <p className="text-[15px] text-tertiary">{streaming ? "Waiting for the first words…" : "Nothing to show yet."}</p>
      ) : (
        <div className="grid w-full text-[15px] leading-relaxed text-foreground-2">
          {/* The whole reply, invisible, holds the final height so nothing jumps. */}
          <div aria-hidden className="invisible [grid-area:1/1]">
            <Blocks blocks={blocks} upTo={Infinity} sources={sources} animate={false} />
          </div>
          <div className="[grid-area:1/1]" aria-live="polite" aria-busy={!done}>
            <Blocks blocks={blocks} upTo={revealed} sources={sources} animate />
          </div>
        </div>
      )}
    </div>
  );
}

function Blocks({ blocks, upTo, sources, animate }: { blocks: Block[]; upTo: number; sources?: Record<string, CitationSource[]>; animate: boolean }) {
  let idx = 0;
  const out: ReactNode[] = [];
  const run = (toks: Tok[]) => {
    const start = idx;
    idx += toks.length;
    const shown = toks.slice(0, Math.max(0, Math.min(toks.length, upTo - start)));
    return shown.map((t, i) => <Word key={i} tok={t} sources={sources} animate={animate} />);
  };
  blocks.forEach((b, bi) => {
    if (idx >= upTo) return;
    if (b.type === "heading") out.push(<h4 key={bi} className="text-lg font-medium tracking-tight text-foreground">{run(b.toks)}</h4>);
    else if (b.type === "p") out.push(<p key={bi}>{run(b.toks)}</p>);
    else if (b.type === "list") {
      const items: ReactNode[] = [];
      b.items.forEach((it, ii) => {
        if (idx < upTo) items.push(<li key={ii}>{run(it)}</li>);
        else idx += it.length;
      });
      out.push(
        <ul key={bi} className="list-disc space-y-1 ps-5 marker:text-tertiary">
          {items}
        </ul>,
      );
    } else {
      idx += 1;
      out.push(
        <pre key={bi} className={cn("overflow-x-auto rounded-xl border border-border bg-card px-3 py-2.5 font-mono text-[13px] leading-6 text-foreground", animate && "k-word")}>
          <code>{b.text}</code>
        </pre>,
      );
    }
  });
  return <div className="space-y-3">{out}</div>;
}

function Word({ tok, sources, animate }: { tok: Tok; sources?: Record<string, CitationSource[]>; animate: boolean }) {
  if (tok.kind === "cite") {
    const list = sources?.[tok.key];
    if (!list?.length) return null;
    return (
      <span className={cn("inline-block", animate && "k-word")}>
        <InlineCitations sources={list} />
      </span>
    );
  }
  const cls = cn(animate && "k-word", tok.bold && "font-medium text-foreground", tok.code && "rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.8125rem]");
  return (
    <>
      {tok.space && " "}
      <span className={cls}>{tok.text}</span>
    </>
  );
}
