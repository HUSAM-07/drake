// Terminal Animation, from cult-ui (cult-ui.com/docs/components/terminal-animation): composable
// primitives that type a command and reveal its output, with one tab per scenario.
// Local changes, so it fits shipwith (docs/DESIGN.md, "Cult UI"):
//   - colours are the --term-* tokens (index.css): a terminal is always dark, in either theme;
//   - Slot comes from radix-ui and the controllable state is local, so no new dependencies;
//   - `startOnView`: nothing types until the window scrolls into view;
//   - `autoAdvance` (and `loop`): after a scenario finishes, play the next, until someone picks a tab;
//   - reduced motion shows every scenario finished, with no typing and no slide-up;
//   - tabs are WAI-ARIA tabs: one tab stop, arrows and Home/End move between them;
//   - the demo data (defaultTerminalTabs) and the background image layer are left out.
import { useReducedMotion } from "motion/react";
import { Slot } from "radix-ui";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TerminalLine {
  text: string;
  /** A text-term-* class (text-term-ok, text-term-dim…). */
  color?: string;
  /** Milliseconds before the next line appears. */
  delay?: number;
}

export interface TabContent {
  label: string;
  command: string;
  lines: TerminalLine[];
}

export type TerminalAnimationRootProps = React.ComponentProps<"div"> & {
  tabs: TabContent[];
  defaultActiveTab?: number;
  activeTab?: number;
  onActiveTabChange?: (index: number) => void;
  /** Hide the cursor once the output finishes. */
  hideCursorOnComplete?: boolean;
  /** Wait until the terminal is on screen before typing. */
  startOnView?: boolean;
  /** Milliseconds to rest on a finished scenario before playing the next. Stops once a tab is picked. */
  autoAdvance?: number;
  /** With autoAdvance: start over after the last scenario (default), or stop on it. */
  loop?: boolean;
};

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

interface TerminalAnimationContextValue {
  activeTab: number;
  setActiveTab: (index: number) => void;
  /** A tab picked by a person: stops autoAdvance. */
  selectTab: (index: number) => void;
  commandTyped: string;
  isTypingCommand: boolean;
  showCursor: boolean;
  visibleLines: number;
  currentTab: TabContent;
  tabs: TabContent[];
  id: string;
}

const TerminalAnimationContext = createContext<TerminalAnimationContextValue | undefined>(undefined);

function useTerminalAnimationContext() {
  const ctx = useContext(TerminalAnimationContext);
  if (!ctx) throw new Error("TerminalAnimation components must be used within TerminalAnimationRoot");
  return ctx;
}

/** Controlled when `prop` is set, otherwise its own state. */
function useControllableState<T>({ prop, defaultProp, onChange }: { prop?: T; defaultProp: T; onChange?: (v: T) => void }) {
  const [own, setOwn] = useState(defaultProp);
  const controlled = prop !== undefined;
  const value = controlled ? prop : own;
  const set = useCallback(
    (v: T) => {
      if (!controlled) setOwn(v);
      if (v !== value) onChange?.(v);
    },
    [controlled, onChange, value],
  );
  return [value, set] as const;
}

let ids = 0;

// ---------------------------------------------------------------------------
// Root
// ---------------------------------------------------------------------------

export function TerminalAnimationRoot({
  tabs,
  defaultActiveTab = 0,
  activeTab: activeTabProp,
  onActiveTabChange,
  hideCursorOnComplete = true,
  startOnView = false,
  autoAdvance,
  loop = true,
  className,
  children,
  ...props
}: TerminalAnimationRootProps) {
  const [activeTab, setActiveTab] = useControllableState({ prop: activeTabProp, defaultProp: defaultActiveTab, onChange: onActiveTabChange });
  const reduced = useReducedMotion();
  const [id] = useState(() => `term-${++ids}`);
  const rootRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(!startOnView);
  const [picked, setPicked] = useState(false);

  const [visibleLines, setVisibleLines] = useState(0);
  const [commandTyped, setCommandTyped] = useState("");
  const [isTypingCommand, setIsTypingCommand] = useState(true);
  const [showCursor, setShowCursor] = useState(true);
  const timeouts = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => timeouts.current.push(setTimeout(fn, ms));

  const clearTimeouts = useCallback(() => {
    timeouts.current.forEach(clearTimeout);
    timeouts.current = [];
  }, []);

  useEffect(() => {
    if (inView || !rootRef.current) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setInView(true), { threshold: 0.3 });
    io.observe(rootRef.current);
    return () => io.disconnect();
  }, [inView]);

  const safeActiveTab = Math.min(Math.max(activeTab, 0), tabs.length - 1);
  const currentTab = tabs[safeActiveTab];
  const advance = autoAdvance !== undefined && !picked && tabs.length > 1 && (loop || safeActiveTab < tabs.length - 1);

  useEffect(() => {
    clearTimeouts();
    const tab = tabs[safeActiveTab];
    if (!tab) return;
    const next = () => setActiveTab((safeActiveTab + 1) % tabs.length);

    // Reduced motion: the scenario, finished. autoAdvance still turns the page, just without typing.
    if (reduced) {
      setCommandTyped(tab.command);
      setIsTypingCommand(false);
      setVisibleLines(tab.lines.length);
      setShowCursor(!hideCursorOnComplete);
      if (advance && inView) later(next, autoAdvance! + 2000);
      return clearTimeouts;
    }

    setVisibleLines(0);
    setCommandTyped("");
    setIsTypingCommand(true);
    setShowCursor(true);
    if (!inView) return clearTimeouts;

    let char = 0;
    const showLines = (i: number) => {
      setVisibleLines(i);
      if (i < tab.lines.length) return later(() => showLines(i + 1), tab.lines[i].delay ?? 100);
      if (hideCursorOnComplete) later(() => setShowCursor(false), 600);
      if (advance) later(next, autoAdvance!);
    };
    const typeCommand = () => {
      if (char <= tab.command.length) {
        setCommandTyped(tab.command.slice(0, char++));
        later(typeCommand, 25 + Math.random() * 35);
      } else {
        later(() => {
          setIsTypingCommand(false);
          showLines(0);
        }, 250);
      }
    };
    later(typeCommand, 300);
    return clearTimeouts;
    // setActiveTab changes identity with the value; the effect already re-runs on safeActiveTab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safeActiveTab, tabs, inView, reduced, hideCursorOnComplete, advance, autoAdvance, clearTimeouts]);

  const selectTab = useCallback(
    (i: number) => {
      setPicked(true);
      setActiveTab(i);
    },
    [setActiveTab],
  );

  const value: TerminalAnimationContextValue = {
    activeTab: safeActiveTab,
    setActiveTab,
    selectTab,
    commandTyped,
    isTypingCommand,
    showCursor,
    visibleLines,
    currentTab,
    tabs,
    id,
  };

  return (
    <TerminalAnimationContext.Provider value={value}>
      <div ref={rootRef} className={className} data-slot="terminal-animation-root" {...props}>
        {children}
      </div>
    </TerminalAnimationContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export type TerminalAnimationContainerProps = React.ComponentProps<"div">;

export function TerminalAnimationContainer({ className, ...props }: TerminalAnimationContainerProps) {
  return <div className={cn("relative w-full", className)} data-slot="terminal-animation-container" {...props} />;
}

export type TerminalAnimationWindowProps = React.ComponentProps<"div"> & {
  /** Minimum height of the window, so scenarios of different lengths don't move the page. */
  minHeight?: string;
  /** Slide up when it enters the viewport. */
  animateOnVisible?: boolean;
};

export function TerminalAnimationWindow({ className, minHeight, animateOnVisible = false, style, ...props }: TerminalAnimationWindowProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const animate = animateOnVisible && !reduced;
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!animate || !ref.current) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setShown(true), { threshold: 0.1 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [animate]);

  return (
    <div
      ref={ref}
      className={cn(
        "relative flex flex-col overflow-hidden rounded-xl border border-term-border bg-term text-term-fg shadow-card",
        animate && "transition-transform duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)]",
        animate && (shown ? "translate-y-0" : "translate-y-16"),
        className,
      )}
      data-slot="terminal-animation-window"
      style={minHeight ? { minHeight, ...style } : style}
      {...props}
    />
  );
}

/** The window's title bar: three dots and an optional title. */
export function TerminalAnimationTitleBar({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    <div className={cn("flex items-center gap-3 border-b border-term-border px-4 py-2.5", className)} data-slot="terminal-animation-title-bar" {...props}>
      <span aria-hidden className="flex gap-1.5">
        {[0, 1, 2].map((d) => (
          <span key={d} className="size-2.5 rounded-full bg-term-chrome" />
        ))}
      </span>
      {children}
    </div>
  );
}

export type TerminalAnimationContentProps = React.ComponentProps<"div">;

export function TerminalAnimationContent({ className, ...props }: TerminalAnimationContentProps) {
  return <div className={cn("flex-1 px-5 py-4 font-mono text-[12.5px] leading-relaxed", className)} data-slot="terminal-animation-content" {...props} />;
}

// ---------------------------------------------------------------------------
// Prompt, output, cursor
// ---------------------------------------------------------------------------

export type TerminalAnimationBlinkingCursorProps = React.ComponentProps<"span">;

export function TerminalAnimationBlinkingCursor({ className, ...props }: TerminalAnimationBlinkingCursorProps) {
  return <span aria-hidden className={cn("animate-caret-blink ml-0.5 inline-block h-[1.1em] w-[0.55em] translate-y-[0.2em] bg-term-fg", className)} data-slot="terminal-animation-blinking-cursor" {...props} />;
}

export type TerminalAnimationCommandBarProps = React.ComponentProps<"div"> & {
  /** The cursor while typing; a block by default. */
  cursor?: ReactNode;
};

export function TerminalAnimationCommandBar({ className, cursor, ...props }: TerminalAnimationCommandBarProps) {
  const { commandTyped, isTypingCommand, showCursor, currentTab } = useTerminalAnimationContext();
  return (
    <div className={cn("min-w-0 break-words", className)} data-slot="terminal-animation-command" {...props}>
      {/* Screen readers get the whole command at once, not a letter at a time. */}
      <span className="sr-only">{currentTab.command}</span>
      <span aria-hidden>{commandTyped}</span>
      {isTypingCommand && showCursor && (cursor ?? <TerminalAnimationBlinkingCursor />)}
    </div>
  );
}

export type TerminalAnimationOutputLineProps = React.ComponentProps<"div"> & { line: TerminalLine; visible: boolean };

export function TerminalAnimationOutputLine({ line, visible, className, ...props }: TerminalAnimationOutputLineProps) {
  if (!visible) return null;
  return (
    <div className={cn("whitespace-pre-wrap", line.color ?? "text-term-dim", className)} data-slot="terminal-animation-output-line" {...props}>
      {line.text || " "}
    </div>
  );
}

export type TerminalAnimationOutputProps = React.ComponentProps<"div"> & {
  /** Draw each line yourself: (line, index, visible). */
  renderLine?: (line: TerminalLine, index: number, visible: boolean) => ReactNode;
};

export function TerminalAnimationOutput({ className, renderLine, ...props }: TerminalAnimationOutputProps) {
  const { isTypingCommand, visibleLines, currentTab, activeTab } = useTerminalAnimationContext();
  if (isTypingCommand) return null;
  return (
    <div className={className} data-slot="terminal-animation-output" {...props}>
      {currentTab.lines.map((line, i) => {
        const visible = i < visibleLines;
        const key = `${activeTab}-${i}`;
        if (renderLine) {
          const content = renderLine(line, i, visible);
          return visible || content ? <div key={key}>{content}</div> : null;
        }
        return <TerminalAnimationOutputLine key={key} line={line} visible={visible} />;
      })}
    </div>
  );
}

export type TerminalAnimationTrailingPromptProps = React.ComponentProps<"div">;

/** A fresh prompt once the output has finished. */
export function TerminalAnimationTrailingPrompt({ className, children, ...props }: TerminalAnimationTrailingPromptProps) {
  const { isTypingCommand, showCursor, visibleLines, currentTab } = useTerminalAnimationContext();
  if (isTypingCommand || !showCursor || visibleLines < currentTab.lines.length) return null;
  return (
    <div className={className} data-slot="terminal-animation-trailing-prompt" {...props}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

export type TerminalAnimationTabListProps = React.ComponentProps<"div">;

export function TerminalAnimationTabList({ className, onKeyDown, ...props }: TerminalAnimationTabListProps) {
  const { activeTab, selectTab, tabs, id } = useTerminalAnimationContext();
  const ref = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    const last = tabs.length - 1;
    const next = { ArrowRight: activeTab === last ? 0 : activeTab + 1, ArrowLeft: activeTab === 0 ? last : activeTab - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    selectTab(next);
    ref.current?.querySelector<HTMLElement>(`#${id}-tab-${next}`)?.focus();
  };
  return <div ref={ref} aria-label="Terminal commands" className={className} data-slot="terminal-animation-tab-list" role="tablist" onKeyDown={onKey} {...props} />;
}

export type TerminalAnimationTabTriggerProps = React.ComponentPropsWithoutRef<"button"> & {
  index: number;
  /** Merge onto the child instead of rendering a button. */
  asChild?: boolean;
};

export function TerminalAnimationTabTrigger({ index, asChild = false, className, children, ...props }: TerminalAnimationTabTriggerProps) {
  const { activeTab, selectTab, id } = useTerminalAnimationContext();
  const active = activeTab === index;
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      {...(asChild ? {} : { type: "button" as const })}
      id={`${id}-tab-${index}`}
      role="tab"
      aria-selected={active}
      tabIndex={active ? 0 : -1}
      data-state={active ? "active" : "inactive"}
      data-slot="terminal-animation-tab-trigger"
      onClick={() => selectTab(index)}
      className={className}
      {...props}
    >
      {children}
    </Comp>
  );
}

export function useTerminalAnimation() {
  return useTerminalAnimationContext();
}
