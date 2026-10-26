// Document Agent (Kobra): an agent's draft beside its chat, each claim chipped with its source.
// The panel on the left holds the conversation (numbered references (1)(2)… in the reply) and a
// composer; the document on the right has a toolbar (close, expand, "Drafted from N sources",
// history, copy, folder, download, Share) and a paper with a title and sections whose passages
// carry source chips. Hovering a reference or a chip lights its passage on both sides; clicking
// pins it (`pinned` / `onPinnedChange`) and scrolls it into view. Selecting text in the document
// raises an edit bar ("Ask for a change") that reports through `onEdit`. On phones the chat and
// the document become two tabs. Eleven parts: DocumentAgent, DocumentAgentPanel,
// DocumentAgentMessage, DocumentAgentReference, DocumentAgentComposer, DocumentAgentDocument,
// DocumentAgentToolbar, DocumentAgentTitle, DocumentAgentSection, DocumentAgentPassage,
// DocumentAgentSource.
import {
  Children,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Check, Copy, CornersIn, CornersOut, Download, Folder, History, Plus, Sparkle, X } from "@/components/icons-kobra";
import { cn, copyText, DUR, EASE, useControllableState, useReducedMotion } from "./_shared";
import { Button } from "./button";

export interface DocumentEdit {
  /** The selected text. */
  text: string;
  /** What the person asked for. */
  instruction: string;
  /** The passage the selection starts in, if any. */
  passage: string | null;
}

interface Ctx {
  active: string | null;
  pinned: string | null;
  setPinned: (id: string | null) => void;
  setHovered: (id: string | null) => void;
  onEdit?: (edit: DocumentEdit) => void;
  tab: "chat" | "document";
  setTab: (t: "chat" | "document") => void;
  expanded: boolean;
  setExpanded: (v: boolean) => void;
  sources: number;
  register: (key: string) => () => void;
  pageRef: React.RefObject<HTMLDivElement | null>;
}
const DocContext = createContext<Ctx | null>(null);
function useDoc() {
  const ctx = useContext(DocContext);
  if (!ctx) throw new Error("Document Agent parts must be inside <DocumentAgent>");
  return ctx;
}

/** Scroll `el` into the middle of `container` without moving the page. */
function scrollWithin(container: HTMLElement | null, el: HTMLElement | null, smooth: boolean) {
  if (!container || !el) return;
  const c = container.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  if (r.top >= c.top + 24 && r.bottom <= c.bottom - 24) return;
  container.scrollTo({ top: container.scrollTop + (r.top - c.top) - c.height / 3, behavior: smooth ? "smooth" : "auto" });
}

// ---------------------------------------------------------------------------------- root
export interface DocumentAgentProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  /** The panel, then the document. */
  children: ReactNode;
  pinned?: string | null;
  defaultPinned?: string | null;
  onPinnedChange?: (passage: string | null) => void;
  /** Turns on the edit bar for selected text. */
  onEdit?: (edit: DocumentEdit) => void;
}

export function DocumentAgent({ children, pinned: pinnedProp, defaultPinned = null, onPinnedChange, onEdit, className, ...props }: DocumentAgentProps) {
  const [pinned, setPinned] = useControllableState<string | null>({ value: pinnedProp, defaultValue: defaultPinned, onChange: onPinnedChange });
  const [hovered, setHovered] = useState<string | null>(null);
  const [tab, setTab] = useState<"chat" | "document">("chat");
  const [expanded, setExpanded] = useState(false);
  const [keys, setKeys] = useState<Map<string, number>>(new Map());
  const pageRef = useRef<HTMLDivElement>(null);
  const register = useCallback((key: string) => {
    setKeys((m) => new Map(m).set(key, (m.get(key) ?? 0) + 1));
    return () =>
      setKeys((m) => {
        const n = new Map(m);
        const v = (n.get(key) ?? 1) - 1;
        if (v <= 0) n.delete(key);
        else n.set(key, v);
        return n;
      });
  }, []);

  const tabs = [
    { id: "chat" as const, label: "Chat" },
    { id: "document" as const, label: "Document" },
  ];

  return (
    <DocContext.Provider
      value={{ active: hovered ?? pinned, pinned, setPinned, setHovered, onEdit, tab, setTab, expanded, setExpanded, sources: keys.size, register, pageRef }}
    >
      <div data-slot="document-agent" className={cn("flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card", className)} {...props}>
        <div role="tablist" aria-label="View" className="m-2 mb-0 flex shrink-0 rounded-full bg-muted p-[3px] md:hidden">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              data-sound="select"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "h-8 flex-1 rounded-full text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                tab === t.id ? "bg-background text-foreground shadow-card" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className={cn("grid min-h-0 flex-1 grid-cols-1", !expanded && "md:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]")}>{children}</div>
      </div>
    </DocContext.Provider>
  );
}

// ---------------------------------------------------------------------------------- panel
export function DocumentAgentPanel({ children, footer, className, ...props }: HTMLAttributes<HTMLElement> & { footer?: ReactNode }) {
  const { tab, expanded } = useDoc();
  return (
    <aside
      data-slot="document-agent-panel"
      aria-label="Conversation"
      className={cn("min-h-0 flex-col bg-background md:border-e md:border-border", tab === "chat" ? "flex" : "hidden", expanded ? "md:hidden" : "md:flex", className)}
      {...props}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-4 pt-5 pb-4">{children}</div>
      {footer}
    </aside>
  );
}

export function DocumentAgentMessage({ role, children, className, ...props }: HTMLAttributes<HTMLDivElement> & { role: "user" | "assistant" }) {
  return (
    <div
      data-slot="document-agent-message"
      data-role={role}
      className={cn(
        role === "user" ? "max-w-[85%] self-end rounded-[18px] bg-primary px-3.5 py-2 text-sm leading-snug text-primary-foreground" : "text-sm leading-7 text-foreground",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

/** A numbered reference in the reply, tied to a passage. */
export function DocumentAgentReference({ passage, children, className }: { passage: string; children: ReactNode; className?: string }) {
  const { active, pinned, setPinned, setHovered, setTab } = useDoc();
  const on = active === passage;
  return (
    <button
      type="button"
      data-slot="document-agent-reference"
      data-sound="select"
      data-active={on || undefined}
      aria-pressed={pinned === passage}
      aria-label={`Reference ${typeof children === "string" || typeof children === "number" ? children : ""}: show the passage`}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(passage)}
      onPointerLeave={() => setHovered(null)}
      onFocus={(e) => e.currentTarget.matches(":focus-visible") && setHovered(passage)}
      onBlur={() => setHovered(null)}
      onClick={() => {
        const next = pinned === passage ? null : passage;
        setPinned(next);
        if (next && typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches) setTab("document");
      }}
      className={cn(
        "mx-0.5 inline-grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 align-[1px] text-[11px] leading-none font-medium tabular-nums outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring",
        on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-secondary hover:text-foreground",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function DocumentAgentComposer({
  placeholder = "Ask for a change",
  hint = "The agent can make mistakes. Check important details.",
  onSubmit,
  disabled,
  className,
}: {
  placeholder?: string;
  hint?: ReactNode;
  onSubmit?: (text: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [text, setText] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSubmit?.(t);
    setText("");
  };
  return (
    <div data-slot="document-agent-composer" className={cn("shrink-0 px-3 pb-2", className)}>
      <form onSubmit={submit} className="flex items-center gap-1 rounded-full border border-border bg-popover p-1 shadow-flyout focus-within:border-strong">
        <button type="button" aria-label="Add files" className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <Plus size={16} />
        </button>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          disabled={disabled}
          className="h-8 min-w-0 flex-1 bg-transparent px-1 text-sm text-foreground outline-none placeholder:text-muted-foreground max-sm:text-base"
        />
        <button
          type="submit"
          aria-label="Send"
          data-sound="tap"
          disabled={disabled || !text.trim()}
          className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground outline-none transition-opacity hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-35"
        >
          <ArrowUp size={15} weight="bold" />
        </button>
      </form>
      {hint && <p className="mt-1.5 text-center text-[11px] text-tertiary">{hint}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------------- document
export function DocumentAgentToolbar({
  title,
  subtitle,
  onClose,
  onShare,
  onHistory,
  onOpenFolder,
  className,
}: {
  title: string;
  /** Defaults to "Drafted from N sources", counted from the chips in the document. */
  subtitle?: ReactNode;
  onClose?: () => void;
  onShare?: () => void;
  onHistory?: () => void;
  onOpenFolder?: () => void;
  className?: string;
}) {
  const { expanded, setExpanded, sources, pageRef } = useDoc();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(id);
  }, [copied]);
  const iconBtn =
    "grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";
  const download = () => {
    const text = pageRef.current?.innerText ?? "";
    const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "document"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div data-slot="document-agent-toolbar" className={cn("flex shrink-0 items-center gap-1 px-2 py-2 sm:px-3", className)}>
      <div className="flex shrink-0 items-center rounded-full bg-background k-raise">
        {onClose && (
          <button type="button" aria-label="Close document" data-sound="close" onClick={onClose} className={iconBtn}>
            <X size={15} />
          </button>
        )}
        <button type="button" aria-label={expanded ? "Show the chat" : "Expand the document"} aria-pressed={expanded} onClick={() => setExpanded(!expanded)} className={cn(iconBtn, "max-md:hidden")}>
          {expanded ? <CornersIn size={15} /> : <CornersOut size={15} />}
        </button>
      </div>
      <div className="ms-1.5 min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={title}>
          {title}
        </p>
        <p className="truncate text-xs text-muted-foreground">{subtitle ?? `Drafted from ${sources} source${sources === 1 ? "" : "s"}`}</p>
      </div>
      <div className="flex shrink-0 items-center">
        <button type="button" aria-label="Version history" onClick={onHistory} className={cn(iconBtn, "max-sm:hidden")}>
          <History size={16} />
        </button>
        <button
          type="button"
          aria-label={copied ? "Copied" : "Copy document"}
          data-sound="copy"
          onClick={async () => setCopied(await copyText(pageRef.current?.innerText ?? ""))}
          className={iconBtn}
        >
          {copied ? <Check size={16} className="text-success" /> : <Copy size={16} />}
        </button>
        <button type="button" aria-label="Save to folder" onClick={onOpenFolder} className={cn(iconBtn, "max-sm:hidden")}>
          <Folder size={16} />
        </button>
        <button type="button" aria-label="Download" onClick={download} className={iconBtn}>
          <Download size={16} />
        </button>
      </div>
      <Button size="sm" className="ms-1" onClick={onShare}>
        Share
      </Button>
    </div>
  );
}

/** The right side: the toolbar, then the paper with everything else. */
export function DocumentAgentDocument({ children, className, ...props }: HTMLAttributes<HTMLElement>) {
  const { tab, pageRef, pinned, onEdit } = useDoc();
  const reduced = useReducedMotion();
  const scrollRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLFormElement>(null);
  const [sel, setSel] = useState<{ text: string; passage: string | null; top: number; left: number } | null>(null);
  const [instruction, setInstruction] = useState("");
  const all = Children.toArray(children);
  const toolbar = all.filter((c) => isValidElement(c) && c.type === DocumentAgentToolbar);
  const body = all.filter((c) => !(isValidElement(c) && c.type === DocumentAgentToolbar));

  // Bring a pinned passage into view.
  useEffect(() => {
    if (!pinned) return;
    const el = pageRef.current?.querySelector<HTMLElement>(`[data-passage="${CSS.escape(pinned)}"]`);
    scrollWithin(scrollRef.current, el ?? null, !reduced);
  }, [pinned, pageRef, reduced]);

  // Selecting text in the paper raises the edit bar.
  useEffect(() => {
    if (!onEdit) return;
    let t = 0;
    const read = () => {
      if (barRef.current?.contains(document.activeElement)) return;
      const s = window.getSelection();
      const page = pageRef.current;
      const scroller = scrollRef.current;
      if (!s || s.isCollapsed || !page || !scroller || !s.rangeCount || !page.contains(s.anchorNode) || !page.contains(s.focusNode)) {
        setSel(null);
        return;
      }
      const text = s.toString().trim();
      if (!text) return setSel(null);
      const r = s.getRangeAt(0).getBoundingClientRect();
      const c = scroller.getBoundingClientRect();
      const anchor = s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode?.parentElement;
      const passage = anchor?.closest<HTMLElement>("[data-passage]")?.dataset.passage ?? null;
      const width = Math.min(320, c.width - 16);
      setSel({
        text,
        passage,
        top: Math.max(8, r.top - c.top + scroller.scrollTop - 52),
        left: Math.max(8, Math.min(c.width - width - 8, r.left - c.left + r.width / 2 - width / 2)),
      });
    };
    const onChange = () => {
      window.clearTimeout(t);
      t = window.setTimeout(read, 120);
    };
    document.addEventListener("selectionchange", onChange);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("selectionchange", onChange);
    };
  }, [onEdit, pageRef]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!sel || !instruction.trim()) return;
    onEdit?.({ text: sel.text, instruction: instruction.trim(), passage: sel.passage });
    setInstruction("");
    setSel(null);
    window.getSelection()?.removeAllRanges();
  };

  return (
    <section data-slot="document-agent-document" aria-label="Document" className={cn("min-h-0 min-w-0 flex-col", tab === "document" ? "flex" : "hidden", "md:flex", className)} {...props}>
      {toolbar}
      <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2 sm:px-6 sm:pb-6">
        <article ref={pageRef} className="mx-auto max-w-2xl rounded-xl border border-border-faint bg-elevated px-5 py-6 text-[15px] leading-7 text-foreground-2 sm:px-10 sm:py-10">
          {body}
        </article>
        <AnimatePresence>
          {sel && (
            <motion.form
              ref={barRef}
              key="edit"
              onSubmit={submit}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setSel(null);
                }
              }}
              data-slot="document-agent-edit-bar"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: DUR.fast, ease: EASE }}
              className="absolute z-20 flex items-center gap-1 rounded-full border border-border bg-popover p-1 ps-3 shadow-flyout"
              style={{ top: sel.top, left: sel.left, width: "min(320px, calc(100% - 16px))" }}
            >
              <Sparkle size={14} className="shrink-0 text-muted-foreground" />
              <input
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="Ask for a change"
                aria-label={`Ask for a change to “${sel.text.slice(0, 60)}”`}
                className="h-7 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground max-sm:text-base"
              />
              <button
                type="submit"
                aria-label="Send the change"
                disabled={!instruction.trim()}
                className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground outline-none hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-35"
              >
                <ArrowUp size={13} weight="bold" />
              </button>
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}

export function DocumentAgentTitle({ children, className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h1 data-slot="document-agent-title" className={cn("mb-6 text-display-md font-medium tracking-tight text-foreground", className)} {...props}>
      {children}
    </h1>
  );
}

export function DocumentAgentSection({ title, children, className, ...props }: Omit<HTMLAttributes<HTMLElement>, "title"> & { title: ReactNode }) {
  return (
    <section data-slot="document-agent-section" className={cn("mb-6 last:mb-0", className)} {...props}>
      <h2 className="mb-2 text-base font-medium text-foreground">{title}</h2>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

/** A claim in the document. Its source chips and the chat's references light it up. */
export function DocumentAgentPassage({ id, children, className, ...props }: HTMLAttributes<HTMLSpanElement> & { id: string }) {
  const { active, pinned } = useDoc();
  const on = active === id;
  return (
    <span
      data-slot="document-agent-passage"
      data-passage={id}
      data-active={on || undefined}
      data-pinned={pinned === id || undefined}
      className={cn("rounded-[3px] box-decoration-clone transition-colors duration-250", on && "bg-chart-5/20 text-foreground", className)}
      {...props}
    >
      {children}
    </span>
  );
}

/** A source chip after a claim. */
export function DocumentAgentSource({ passage, icon, children, className }: { passage: string; icon?: ReactNode; children: ReactNode; className?: string }) {
  const { active, pinned, setPinned, setHovered, register } = useDoc();
  const key = typeof children === "string" ? children : passage;
  useEffect(() => register(key), [key, register]);
  const on = active === passage;
  return (
    <button
      type="button"
      data-slot="document-agent-source"
      data-sound="select"
      data-active={on || undefined}
      aria-pressed={pinned === passage}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(passage)}
      onPointerLeave={() => setHovered(null)}
      onFocus={(e) => e.currentTarget.matches(":focus-visible") && setHovered(passage)}
      onBlur={() => setHovered(null)}
      onClick={() => setPinned(pinned === passage ? null : passage)}
      className={cn(
        "mx-0.5 inline-flex h-5 max-w-56 items-center gap-1 rounded-md border px-1.5 align-[1px] text-[11px] leading-none outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring [&_img]:size-3 [&_svg]:size-3 [&_svg]:shrink-0",
        on ? "border-strong bg-accent text-foreground" : "border-border bg-background text-muted-foreground hover:text-foreground",
        className,
      )}
    >
      {icon}
      <span className="truncate">{children}</span>
    </button>
  );
}
