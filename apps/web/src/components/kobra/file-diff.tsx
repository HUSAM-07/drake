// File Diff (Kobra): the change an agent proposes to one file, as a unified diff. A header with
// the file's path and its +/− counts; old and new line-number gutters; added and removed rows
// tinted with a +/− marker and a bar at the left edge (solid for added, hatched for removed);
// light TS/JS colouring from a small tokenizer of our own; long unchanged runs folded behind
// "Show 12 unchanged lines"; screen-reader text "Removed:" / "Added:" on each changed row;
// optional Accept / Reject. Long lines scroll sideways inside the code column, the gutters stay.
//
// `children` is the diff text: each line starts with "+", "-" or " " (a line with none of these
// is treated as unchanged), and "@@ -12,4 +12,6 @@" headers reset the line numbers.
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronsUpDown, FileCode, X } from "@/components/icons-kobra";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";
import { Button } from "./button";
import { Badge } from "./badge";

type Row =
  | { kind: "ctx" | "add" | "del"; old?: number; new?: number; text: string }
  | { kind: "hunk"; text: string }
  | { kind: "fold"; id: number; rows: Row[] };

function parseDiff(text: string, oldStart: number, newStart: number): Row[] {
  const lines = text.replace(/\r\n/g, "\n").replace(/^\n+|\n+$/g, "").split("\n");
  if (lines.length === 1 && lines[0] === "") return [];
  let o = oldStart;
  let n = newStart;
  const rows: Row[] = [];
  for (const line of lines) {
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/);
    if (hunk) {
      o = Number(hunk[1]);
      n = Number(hunk[2]);
      rows.push({ kind: "hunk", text: line });
    } else if (line.startsWith("+")) rows.push({ kind: "add", new: n++, text: line.slice(1) });
    else if (line.startsWith("-")) rows.push({ kind: "del", old: o++, text: line.slice(1) });
    else rows.push({ kind: "ctx", old: o++, new: n++, text: line.startsWith(" ") ? line.slice(1) : line });
  }
  return rows;
}

/** Fold unchanged runs longer than the context around changes. */
function fold(rows: Row[], context: number): Row[] {
  const out: Row[] = [];
  let id = 0;
  let i = 0;
  while (i < rows.length) {
    if (rows[i]!.kind !== "ctx") {
      out.push(rows[i++]!);
      continue;
    }
    let j = i;
    while (j < rows.length && rows[j]!.kind === "ctx") j++;
    const run = rows.slice(i, j);
    const atStart = i === 0 || rows[i - 1]!.kind === "hunk";
    const atEnd = j === rows.length || rows[j]!.kind === "hunk";
    const keepHead = atStart ? 0 : context;
    const keepTail = atEnd ? 0 : context;
    const hidden = run.length - keepHead - keepTail;
    if (hidden >= 4) {
      out.push(...run.slice(0, keepHead));
      out.push({ kind: "fold", id: id++, rows: run.slice(keepHead, run.length - keepTail) });
      out.push(...run.slice(run.length - keepTail));
    } else out.push(...run);
    i = j;
  }
  return out;
}

// ------------------------------------------------------------------- tokenizer (TS / JS)
const KEYWORDS = new Set(
  "const let var function return if else for while do switch case break continue new throw try catch finally class extends import export from default async await typeof instanceof in of void delete yield interface type enum implements public private protected readonly static as satisfies null undefined true false this super".split(
    " ",
  ),
);
const TOKEN = /(\/\/.*$)|(\/\*.*?\*\/)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?)|(\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/g;

export function highlight(line: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of line.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (at > last) out.push(line.slice(last, at));
    const text = m[0];
    let cls: string | undefined;
    if (m[1] || m[2]) cls = "text-tertiary italic";
    else if (m[3]) cls = "text-chart-2";
    else if (m[4]) cls = "text-chart-5";
    else if (m[5]) {
      if (KEYWORDS.has(text)) cls = "text-chart-3";
      else if (line[at + text.length] === "(") cls = "text-chart-4";
      else if (/^[A-Z][a-z]/.test(text)) cls = "text-chart-6";
    }
    out.push(cls ? <span key={at} className={cls}>{text}</span> : text);
    last = at + text.length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

export interface FileDiffProps {
  /** The diff text (see the header comment). */
  children?: string;
  /** File path shown in the header. */
  path: string;
  /** First line numbers when the diff has no @@ header. */
  oldStart?: number;
  newStart?: number;
  /** Unchanged lines kept around each change before the rest folds away. */
  context?: number;
  /** Colour the code: "auto" picks TS/JS colouring from the file extension. */
  language?: "auto" | "ts" | "text";
  /** Shows Accept / Reject in the header. */
  onAccept?: () => void;
  onReject?: () => void;
  className?: string;
}

export function FileDiff({ children = "", path, oldStart = 1, newStart = 1, context = 3, language = "auto", onAccept, onReject, className }: FileDiffProps) {
  const reduced = useReducedMotion();
  const parsed = useMemo(() => parseDiff(children, oldStart, newStart), [children, oldStart, newStart]);
  const rows = useMemo(() => fold(parsed, context), [parsed, context]);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [decision, setDecision] = useState<"accepted" | "rejected" | null>(null);
  const added = parsed.filter((r) => r.kind === "add").length;
  const removed = parsed.filter((r) => r.kind === "del").length;
  const colour = language === "ts" || (language === "auto" && /\.(m|c)?[jt]sx?$/.test(path));

  // Flatten folds that were opened.
  const visible: Row[] = rows.flatMap((r) => (r.kind === "fold" && open.has(r.id) ? r.rows : [r]));
  const digits = Math.max(2, String(Math.max(0, ...parsed.map((r) => ("new" in r ? Math.max(r.new ?? 0, r.old ?? 0) : 0)))).length);
  const num = { minWidth: `${digits}ch` };

  return (
    <figure data-slot="file-diff" data-decision={decision ?? undefined} className={cn("w-full min-w-0 overflow-hidden rounded-xl border border-border bg-card text-card-foreground", className)}>
      <figcaption data-slot="file-diff-header" className="flex min-h-10 items-center gap-2 border-b border-border px-3 py-1.5">
        <FileCode size={15} className="shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate font-mono text-xs text-foreground" title={path} dir="auto">
          {path}
        </span>
        <span aria-hidden className="ms-auto flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
          <span className="text-success">+{added}</span>
          <span className="text-destructive">−{removed}</span>
        </span>
        <span className="sr-only">
          {added} added, {removed} removed
        </span>
        {(onAccept || onReject) && (
          <span className="flex shrink-0 items-center gap-1 ps-1">
            <AnimatePresence mode="popLayout" initial={false}>
              {decision ? (
                <motion.span key="d" initial={{ opacity: 0, scale: reduced ? 1 : 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: DUR.base, ease: EASE }} className="flex items-center gap-1">
                  <Badge tone={decision === "accepted" ? "success" : "neutral"} size="sm" role="status">
                    {decision === "accepted" ? <Check weight="bold" /> : <X weight="bold" />}
                    {decision === "accepted" ? "Accepted" : "Rejected"}
                  </Badge>
                  <Button variant="ghost" size="xs" onClick={() => setDecision(null)}>
                    Undo
                  </Button>
                </motion.span>
              ) : (
                <motion.span key="a" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DUR.fast }} className="flex items-center gap-1">
                  {onReject && (
                    <Button variant="ghost" size="xs" onClick={() => (setDecision("rejected"), onReject())}>
                      Reject
                    </Button>
                  )}
                  {onAccept && (
                    <Button size="xs" onClick={() => (setDecision("accepted"), onAccept())}>
                      Accept
                    </Button>
                  )}
                </motion.span>
              )}
            </AnimatePresence>
          </span>
        )}
      </figcaption>

      {parsed.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">No changes in this file.</p>
      ) : (
        <div dir="ltr" className={cn("flex font-mono text-[13px] leading-6 transition-opacity duration-250", decision === "rejected" && "opacity-55")}>
          {/* Gutters: change bar, old and new numbers, marker. Hidden from screen readers. */}
          <div aria-hidden className="shrink-0 py-2 text-muted-foreground/70 select-none">
            {visible.map((r, i) =>
              r.kind === "fold" || r.kind === "hunk" ? (
                <div key={i} className="flex h-8 items-center bg-muted/60 ps-2 text-tertiary">
                  <ChevronsUpDown size={12} weight="bold" />
                </div>
              ) : (
                <div key={i} className={cn("flex h-6", r.kind === "add" && "bg-success-subtle", r.kind === "del" && "bg-destructive-subtle")}>
                  <span
                    className={cn("w-[3px] shrink-0", r.kind === "add" && "bg-success")}
                    style={r.kind === "del" ? { backgroundImage: "repeating-linear-gradient(45deg, var(--destructive) 0 2px, transparent 2px 4px)" } : undefined}
                  />
                  <span className="flex gap-2 border-e border-border ps-2 pe-2">
                    <span className="text-right" style={num}>
                      {r.old ?? ""}
                    </span>
                    <span className="text-right" style={num}>
                      {r.new ?? ""}
                    </span>
                  </span>
                  <span className={cn("w-7 text-center", r.kind === "add" && "text-success", r.kind === "del" && "text-destructive")}>{r.kind === "add" ? "+" : r.kind === "del" ? "−" : ""}</span>
                </div>
              ),
            )}
          </div>
          {/* Code: scrolls sideways on its own. */}
          <pre className="min-w-0 flex-1 overflow-x-auto py-2">
            <code className="block w-max min-w-full">
              {visible.map((r, i) => {
                if (r.kind === "hunk")
                  return (
                    <div key={i} className="flex h-8 items-center bg-muted/60 pe-4 text-tertiary">
                      {r.text}
                    </div>
                  );
                if (r.kind === "fold")
                  return (
                    <div key={i} className="flex h-8 items-center bg-muted/60 pe-4">
                      <button
                        type="button"
                        data-sound="select"
                        aria-expanded={false}
                        onClick={() => setOpen((s) => new Set(s).add(r.id))}
                        className="sticky start-0 rounded-md px-1.5 py-0.5 font-sans text-xs text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        Show {r.rows.length} unchanged lines
                      </button>
                    </div>
                  );
                return (
                  <div key={i} className={cn("h-6 pe-4 whitespace-pre", r.kind === "add" && "bg-success-subtle", r.kind === "del" && "bg-destructive-subtle", r.kind === "ctx" && "text-muted-foreground")}>
                    {r.kind === "del" && <span className="sr-only select-none">Removed: </span>}
                    {r.kind === "add" && <span className="sr-only select-none">Added: </span>}
                    {r.text === "" ? "​" : colour && r.kind !== "ctx" ? <Fragment>{highlight(r.text)}</Fragment> : r.text}
                  </div>
                );
              })}
            </code>
          </pre>
        </div>
      )}
    </figure>
  );
}
