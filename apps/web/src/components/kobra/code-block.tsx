// Code Block (Kobra): syntax-highlighted code with actions. A header with the file name, a
// download button and a copy button (it confirms with a check for two seconds), line numbers in a
// gutter, and long lines that scroll sideways inside the block. Highlighting is our own small
// tokenizer for ts / tsx / js / jsx (keywords, strings, numbers, comments, types, functions, JSX
// tags and attributes), coloured with the chart hues and the text tones, so it follows the theme.
// Two parts: CodeBlock and CodeBlockHeader; `highlight()` is exported for other code surfaces.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Code, Copy, Download } from "@/components/icons-kobra";
import { cn, copyText, DUR, EASE, useReducedMotion } from "./_shared";

export type CodeLanguage = "ts" | "tsx" | "js" | "jsx";

/* ---------------------------------------------------------------- tokenizer */

export type TokenKind = "plain" | "keyword" | "string" | "number" | "comment" | "type" | "function" | "tag" | "attr" | "punct" | "literal";
export interface Token {
  kind: TokenKind;
  text: string;
}

const KEYWORDS = new Set(
  "as async await break case catch class const continue debugger declare default delete do else enum export extends finally for from function get if implements import in instanceof interface keyof let namespace new of private protected public readonly return satisfies set static super switch this throw try type typeof var void while with yield".split(" "),
);
const LITERALS = new Set(["true", "false", "null", "undefined", "NaN", "Infinity"]);
const PRIMITIVES = new Set(["string", "number", "boolean", "any", "unknown", "never", "object", "symbol", "bigint"]);

const isIdStart = (c: string) => /[A-Za-z_$]/.test(c);
const isId = (c: string) => /[\w$]/.test(c);

/** Splits source into coloured tokens. Small and forgiving: it never throws on odd input. */
export function highlight(code: string, language: CodeLanguage = "ts"): Token[] {
  const jsx = language === "tsx" || language === "jsx";
  const typed = language === "ts" || language === "tsx";
  const out: Token[] = [];
  const push = (kind: TokenKind, text: string) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind && kind === "plain") last.text += text;
    else out.push({ kind, text });
  };
  // The last significant token decides whether "<" opens a JSX tag or compares.
  let lastSig: Token | null = null;
  // JSX tag state: inside "<Tag ...>" (attributes) and how deep in {expressions} we are there.
  let inTag = false;
  let tagBraces = 0;
  let i = 0;
  const n = code.length;

  while (i < n) {
    const c = code[i]!;
    const rest = code.startsWith.bind(code);

    // Comments
    if (rest("//", i)) {
      const end = code.indexOf("\n", i);
      const stop = end === -1 ? n : end;
      push("comment", code.slice(i, stop));
      i = stop;
      continue;
    }
    if (rest("/*", i)) {
      const end = code.indexOf("*/", i + 2);
      const stop = end === -1 ? n : end + 2;
      push("comment", code.slice(i, stop));
      i = stop;
      continue;
    }
    // Strings (template literals keep their ${} as part of the string: good enough for display)
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < n && code[j] !== c) {
        if (code[j] === "\\") j++;
        else if (c !== "`" && code[j] === "\n") break;
        j++;
      }
      const tok = { kind: "string" as const, text: code.slice(i, Math.min(j + 1, n)) };
      push(tok.kind, tok.text);
      lastSig = tok;
      i = Math.min(j + 1, n);
      continue;
    }
    // Numbers
    if (/\d/.test(c) || (c === "." && /\d/.test(code[i + 1] ?? ""))) {
      const m = /^(?:0[xXbBoO][\da-fA-F_]+|\d[\d_]*\.?\d*(?:[eE][+-]?\d+)?|\.\d+)n?/.exec(code.slice(i));
      const text = m ? m[0] : c;
      const tok = { kind: "number" as const, text };
      push(tok.kind, text);
      lastSig = tok;
      i += text.length;
      continue;
    }
    // JSX: opening or closing tags
    if (jsx && c === "<" && !inTag) {
      const prev = lastSig;
      const canOpen = !prev || prev.kind === "keyword" || (prev.kind === "punct" && /[({[,;:?=>&|!}]$/.test(prev.text)) || prev.kind === "tag";
      const m = /^<(\/?)([A-Za-z][\w.:-]*)?/.exec(code.slice(i));
      if (m && (canOpen || m[1]) && (m[2] || code[i + 1] === ">" || m[1])) {
        push("punct", "<" + m[1]);
        if (m[2]) push(/^[A-Z]/.test(m[2]) ? "type" : "tag", m[2]);
        i += m[0].length;
        inTag = true;
        tagBraces = 0;
        lastSig = { kind: "tag", text: m[0] };
        continue;
      }
    }
    if (jsx && inTag && tagBraces === 0) {
      if (rest("/>", i) || c === ">") {
        const t = c === ">" ? ">" : "/>";
        push("punct", t);
        i += t.length;
        inTag = false;
        lastSig = { kind: "tag", text: t };
        continue;
      }
      if (isIdStart(c)) {
        let j = i;
        while (j < n && /[\w$-]/.test(code[j]!)) j++;
        push("attr", code.slice(i, j));
        i = j;
        continue;
      }
    }
    if (jsx && inTag) {
      if (c === "{") tagBraces++;
      if (c === "}") tagBraces = Math.max(0, tagBraces - 1);
    }
    // Words
    if (isIdStart(c)) {
      let j = i;
      while (j < n && isId(code[j]!)) j++;
      const word = code.slice(i, j);
      let k = j;
      while (k < n && code[k] === " ") k++;
      const next = code[k];
      const prevText = lastSig?.text ?? "";
      let kind: TokenKind = "plain";
      if (KEYWORDS.has(word)) kind = "keyword";
      else if (LITERALS.has(word)) kind = "literal";
      else if (typed && PRIMITIVES.has(word) && (prevText.endsWith(":") || prevText === "|" || prevText === "<" || prevText === "&")) kind = "type";
      else if (/^[A-Z]/.test(word) && !/^[A-Z0-9_]+$/.test(word)) kind = "type";
      else if (next === "(" || (next === "=" && code[k + 1] !== "=" && /^\s*(?:async\s*)?\(/.test(code.slice(k + 1)))) kind = "function";
      const tok = { kind, text: word };
      push(kind, word);
      lastSig = tok;
      i = j;
      continue;
    }
    // Whitespace
    if (/\s/.test(c)) {
      let j = i;
      while (j < n && /\s/.test(code[j]!)) j++;
      push("plain", code.slice(i, j));
      i = j;
      continue;
    }
    // Punctuation (one or two characters, so "=>" and "?." stay together)
    const two = code.slice(i, i + 2);
    const p = ["=>", "?.", "??", "&&", "||", "==", "!=", "<=", ">=", "++", "--"].includes(two) ? two : c;
    const tok = { kind: "punct" as const, text: p };
    push("punct", p);
    lastSig = tok;
    i += p.length;
  }
  return out;
}

/** Tokens split into lines (a multi-line comment or string becomes several pieces). */
function toLines(tokens: Token[]): Token[][] {
  const lines: Token[][] = [[]];
  for (const t of tokens) {
    const parts = t.text.split("\n");
    parts.forEach((part, idx) => {
      if (idx > 0) lines.push([]);
      if (part) lines[lines.length - 1]!.push({ kind: t.kind, text: part });
    });
  }
  return lines;
}

const TONE: Record<TokenKind, string | undefined> = {
  plain: undefined,
  punct: "text-muted-foreground",
  keyword: "text-chart-4",
  literal: "text-chart-1",
  string: "text-chart-2",
  number: "text-chart-1",
  comment: "text-tertiary italic",
  type: "text-chart-6",
  function: "text-chart-3",
  tag: "text-chart-7",
  attr: "text-chart-5",
};

/* ---------------------------------------------------------------- parts */

const LANGUAGE_NAME: Record<CodeLanguage, string> = { ts: "TypeScript", tsx: "TSX", js: "JavaScript", jsx: "JSX" };

function IconButton({ label, onClick, children, sound }: { label: string; onClick: () => void; children: ReactNode; sound?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      data-sound={sound ?? "tap"}
      className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors duration-150 outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 [&_svg]:size-4"
    >
      {children}
    </button>
  );
}

export interface CodeBlockHeaderProps {
  filename?: string;
  language?: CodeLanguage;
  /** Text to copy. */
  code: string;
  /** `true` downloads as the file name; a string names the download; `false` hides the button. */
  download?: boolean | string;
  className?: string;
}

/** The figcaption: a code glyph, the name, download and copy. */
export function CodeBlockHeader({ filename, language = "ts", code, download = true, className }: CodeBlockHeaderProps) {
  const reduced = useReducedMotion();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const name = filename ?? LANGUAGE_NAME[language];
  const downloadName = typeof download === "string" ? download : (filename ?? `snippet.${language}`);

  const onCopy = async () => {
    const ok = await copyText(code);
    setCopied(ok);
    setFailed(!ok);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setCopied(false);
      setFailed(false);
    }, 2000);
  };
  const onDownload = () => {
    const url = URL.createObjectURL(new Blob([code], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <figcaption data-slot="code-block-header" className={cn("flex min-w-0 items-center gap-2 border-b border-border-faint py-1 ps-3 pe-1.5", className)}>
      <Code className="size-4 shrink-0 text-muted-foreground" />
      <span dir="auto" className="min-w-0 truncate font-mono text-xs text-foreground" title={name}>
        {name}
      </span>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : failed ? "Copy failed" : ""}
      </span>
      <div className="ms-auto flex shrink-0 items-center gap-0.5">
        {download !== false && (
          <IconButton label={`Download ${downloadName}`} onClick={onDownload}>
            <Download />
          </IconButton>
        )}
        <IconButton label={copied ? "Copied" : `Copy ${name}`} onClick={onCopy} sound="copy">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={copied ? "check" : "copy"}
              className={cn("grid place-items-center", copied && "text-success")}
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6, filter: "blur(2px)" }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6, filter: "blur(2px)" }}
              transition={{ duration: DUR.fast, ease: EASE }}
            >
              {copied ? <Check weight="bold" /> : <Copy />}
            </motion.span>
          </AnimatePresence>
        </IconButton>
      </div>
    </figcaption>
  );
}

export interface CodeBlockProps {
  code: string;
  filename?: string;
  language?: CodeLanguage;
  lineNumbers?: boolean;
  download?: boolean | string;
  className?: string;
}

export function CodeBlock({ code, filename, language = "ts", lineNumbers = true, download = true, className }: CodeBlockProps) {
  const lines = useMemo(() => toLines(highlight(code.replace(/\n$/, ""), language)), [code, language]);
  return (
    <figure data-slot="code-block" data-language={language} className={cn("w-full max-w-full min-w-0 overflow-hidden rounded-xl border bg-card text-card-foreground", className)}>
      <CodeBlockHeader filename={filename} language={language} code={code} download={download} />
      <div dir="ltr" className="flex min-w-0">
        {lineNumbers && (
          <div aria-hidden className="box-content min-w-[2ch] shrink-0 border-e border-border-faint py-2.5 ps-3 pe-2.5 text-end font-mono text-[13px] leading-6 text-tertiary tabular-nums select-none">
            {lines.map((_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
        )}
        <pre
          tabIndex={0}
          aria-label={filename ? `${filename} source` : "Code"}
          className="min-w-0 flex-1 overflow-x-auto py-2.5 ps-3 pe-4 font-mono text-[13px] leading-6 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:ring-inset"
        >
          <code className="block w-max min-w-full">
            {lines.map((line, i) => (
              <div key={i} className="min-h-6">
                {line.map((t, j) =>
                  TONE[t.kind] ? (
                    <span key={j} className={TONE[t.kind]}>
                      {t.text}
                    </span>
                  ) : (
                    <span key={j}>{t.text}</span>
                  ),
                )}
              </div>
            ))}
          </code>
        </pre>
      </div>
    </figure>
  );
}
