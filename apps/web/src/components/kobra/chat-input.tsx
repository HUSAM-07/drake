// Chat Input (Kobra): a composer for prompting an agent. A "+" menu (files, photos,
// connectors), an auto-growing "Ask anything" field (Enter sends, Shift+Enter breaks the line),
// a model picker, a mic for dictation, and one round primary button that morphs: a waveform for
// voice mode while the field is empty, a send arrow once there's text, a stop square while the
// agent is answering. Voice mode and dictation put the composer in a listening state: a soft
// band of the chart hues sweeps around its border (our take on Kobra's Voice Glow, see
// styles/chat-input.css) and live bars follow the level. Dictation uses the microphone
// (getUserMedia, asked for only when the mic is pressed; a refusal shows a note instead); voice
// mode, or any `levels` you pass, drives the same bars without it. Attachments sit as chips
// above the text. Long text moves the toolbar under the field. Disabled and loading states.
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type FormHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { DropdownMenu as Menu } from "radix-ui";
import { ArrowUp, Camera, Check, ChevronDown, Mic, Paperclip, Plugs, Plus, Square, Waveform, X } from "@/components/icons-kobra";
import { IntegrationLogo, type Integration } from "@/components/IntegrationLogo";
import { cn, DUR, EASE, formatBytes, useControllableState, useReducedMotion } from "./_shared";
import { AttachmentFile, AttachmentGroup, type AttachmentState } from "./attachment";
import "./styles/chat-input.css";

export interface ChatInputAttachment {
  id: string;
  name: string;
  /** Bytes. */
  size: number;
  type?: string;
  /** A preview URL for images. */
  url?: string;
  state?: AttachmentState;
  progress?: number;
}

export interface ChatInputMessage {
  text: string;
  attachments: ChatInputAttachment[];
  connectors: Integration[];
  model: string;
}

type ListenSource = "voice" | "mic";

const CONNECTOR_LABEL: Partial<Record<Integration, string>> = {
  github: "GitHub",
  slack: "Slack",
  gmail: "Gmail",
  supabase: "Supabase",
  vercel: "Vercel",
  cloudflare: "Cloudflare",
  "google-drive": "Google Drive",
  telegram: "Telegram",
};

export interface ChatInputProps extends Omit<FormHTMLAttributes<HTMLFormElement>, "defaultValue" | "onChange"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Called with the message when it's sent (Enter or the send button). */
  onSend?: (message: ChatInputMessage) => void;
  placeholder?: string;
  models?: string[];
  model?: string;
  defaultModel?: string;
  onModelChange?: (model: string) => void;
  attachments?: ChatInputAttachment[];
  defaultAttachments?: ChatInputAttachment[];
  onAttachmentsChange?: (attachments: ChatInputAttachment[]) => void;
  /** Connectors offered in the + menu. */
  connectors?: Integration[];
  disabled?: boolean;
  /** The agent is answering: the primary button becomes Stop. */
  loading?: boolean;
  onStop?: () => void;
  listening?: boolean;
  defaultListening?: boolean;
  onListeningChange?: (listening: boolean, source: ListenSource) => void;
  /** Live input levels (0–1) to draw while listening; otherwise the composer makes its own. */
  levels?: number[];
  /** Extra content above the field (context chips, a quoted message). */
  children?: ReactNode;
}

export interface ChatInputHandle {
  focus: () => void;
}

const BARS = 24;

function useLevelsLoop(
  run: boolean,
  source: ListenSource | null,
  external: number[] | undefined,
  stream: MediaStream | null,
  bars: React.RefObject<(HTMLSpanElement | null)[]>,
  form: React.RefObject<HTMLFormElement | null>,
) {
  const ext = useRef(external);
  ext.current = external;
  useEffect(() => {
    if (!run) return;
    let raf = 0;
    let ctx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let data: Uint8Array<ArrayBuffer> | null = null;
    if (source === "mic" && stream && typeof AudioContext !== "undefined") {
      ctx = new AudioContext();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.7;
      ctx.createMediaStreamSource(stream).connect(analyser);
      data = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }
    const values = new Array(BARS).fill(0.1);
    const targets = new Array(BARS).fill(0.1);
    let lastNoise = 0;
    const start = performance.now();
    const frame = (now: number) => {
      const t = (now - start) / 1000;
      const given = ext.current;
      if (given && given.length) {
        for (let i = 0; i < BARS; i++) targets[i] = given[Math.floor((i / BARS) * given.length)] ?? 0;
      } else if (analyser && data) {
        analyser.getByteFrequencyData(data);
        const usable = Math.floor(data.length * 0.6);
        for (let i = 0; i < BARS; i++) {
          // Mirror around the middle so the shape reads as a voice, not a spectrum.
          const k = Math.abs(i - (BARS - 1) / 2) / ((BARS - 1) / 2);
          const bin = 2 + Math.floor(k * (usable - 3));
          targets[i] = Math.min(1, (data[bin]! / 255) * 1.35);
        }
      } else if (now - lastNoise > 90) {
        lastNoise = now;
        // A made-up voice: syllable-ish bursts under a slow phrase envelope, taller in the middle.
        const phrase = 0.55 + 0.45 * Math.sin(t * 0.9);
        const syllable = Math.abs(Math.sin(t * 5.3)) * 0.7 + 0.3;
        for (let i = 0; i < BARS; i++) {
          const bell = 0.45 + 0.55 * Math.sin((Math.PI * i) / (BARS - 1));
          targets[i] = Math.min(1, phrase * syllable * bell * (0.45 + Math.random() * 0.75));
        }
      }
      let sum = 0;
      for (let i = 0; i < BARS; i++) {
        values[i] += (targets[i] - values[i]) * 0.28;
        sum += values[i];
        const el = bars.current?.[i];
        if (el) el.style.transform = `scaleY(${Math.max(0.12, values[i]).toFixed(3)})`;
      }
      form.current?.style.setProperty("--ci-level", (sum / BARS).toFixed(3));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      void ctx?.close();
    };
  }, [run, source, stream, bars, form]);
}

const menuContent =
  "z-50 min-w-52 overflow-hidden rounded-xl bg-popover p-1 text-popover-foreground shadow-flyout outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95";
const menuItem =
  "relative flex h-8 cursor-default items-center gap-2.5 rounded-md px-2 text-sm text-foreground outline-none select-none data-highlighted:bg-accent data-disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground";

const ghostIcon =
  "inline-grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-[color,background-color,transform] duration-150 hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-40 motion-reduce:active:scale-100 data-[state=open]:bg-foreground/[0.06] data-[state=open]:text-foreground";

export const ChatInput = forwardRef<ChatInputHandle, ChatInputProps>(function ChatInput(
  {
    value,
    defaultValue = "",
    onValueChange,
    onSend,
    placeholder = "Ask anything",
    models = ["Opus 5.5", "Sonnet 5", "Haiku 4.5"],
    model,
    defaultModel,
    onModelChange,
    attachments,
    defaultAttachments = [],
    onAttachmentsChange,
    connectors = ["github", "slack", "gmail", "supabase"],
    disabled = false,
    loading = false,
    onStop,
    listening,
    defaultListening = false,
    onListeningChange,
    levels,
    children,
    className,
    onSubmit,
    ...props
  },
  ref,
) {
  const reduced = useReducedMotion();
  const [text, setText] = useControllableState({ value, defaultValue, onChange: onValueChange });
  const [current, setModel] = useControllableState({ value: model, defaultValue: defaultModel ?? models[0] ?? "", onChange: onModelChange });
  const [files, setFiles] = useControllableState<ChatInputAttachment[]>({ value: attachments, defaultValue: defaultAttachments, onChange: onAttachmentsChange });
  const [source, setSource] = useState<ListenSource>("voice");
  const [isListening, setListeningRaw] = useControllableState({
    value: listening,
    defaultValue: defaultListening,
    onChange: (l: boolean) => onListeningChange?.(l, sourceRef.current),
  });
  const sourceRef = useRef<ListenSource>("voice");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [micNote, setMicNote] = useState<string | null>(null);
  const [linked, setLinked] = useState<Integration[]>([]);
  const [tall, setTall] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const deckRef = useRef<HTMLDivElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const barsRef = useRef<(HTMLSpanElement | null)[]>([]);
  const inView = useInView(formRef, { margin: "80px" });

  useImperativeHandle(ref, () => ({ focus: () => areaRef.current?.focus() }), []);

  const hasContent = text.trim().length > 0 || files.length > 0;
  const canSend = hasContent && !disabled && !loading && !files.some((f) => f.state === "uploading");

  /* ---- listening ---- */
  const stopStream = useCallback(() => {
    setStream((s) => {
      s?.getTracks().forEach((t) => t.stop());
      return null;
    });
  }, []);
  const stopListening = useCallback(() => {
    stopStream();
    setListeningRaw(false);
  }, [setListeningRaw, stopStream]);
  const startVoice = () => {
    sourceRef.current = "voice";
    setSource("voice");
    setMicNote(null);
    setListeningRaw(true);
  };
  const toggleMic = async () => {
    if (isListening && source === "mic") return stopListening();
    setMicNote(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicNote("This browser can't reach a microphone. Voice mode still works.");
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      sourceRef.current = "mic";
      setSource("mic");
      setStream(s);
      setListeningRaw(true);
    } catch (err) {
      const name = (err as DOMException)?.name;
      setMicNote(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Microphone access is blocked. Allow it in the site settings, or use voice mode."
          : name === "NotFoundError"
            ? "No microphone found. Plug one in, or use voice mode."
            : "Couldn't start the microphone. Try again, or use voice mode.",
      );
    }
  };
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);
  useEffect(() => {
    if (!micNote) return;
    const t = window.setTimeout(() => setMicNote(null), 6000);
    return () => window.clearTimeout(t);
  }, [micNote]);
  // A controlled `listening={false}` from outside also releases the microphone.
  useEffect(() => {
    if (!isListening) stopStream();
  }, [isListening, stopStream]);
  useLevelsLoop(isListening && inView && !reduced, source, levels, stream, barsRef, formRef);

  /* ---- layout: grow the field, and move the toolbar under it once the text needs the width ---- */
  useLayoutEffect(() => {
    const ta = areaRef.current;
    const deck = deckRef.current;
    if (!ta || !deck) return;
    const fit = () => {
      ta.style.height = "auto";
      ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`;
      ta.style.overflowY = ta.scrollHeight > 160 ? "auto" : "hidden";
      const room = deck.clientWidth - (plusRef.current?.offsetWidth ?? 36) - (rightRef.current?.offsetWidth ?? 120) - 20;
      const need = measureRef.current?.offsetWidth ?? 0;
      setTall(text.includes("\n") || need > room);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(deck);
    return () => ro.disconnect();
  }, [text, tall, isListening]);

  /* ---- attachments ---- */
  const addFiles = (list: FileList | null) => {
    if (!list?.length) return;
    const added: ChatInputAttachment[] = Array.from(list).map((f) => ({
      id: `${f.name}-${f.size}-${f.lastModified}-${Math.random().toString(36).slice(2, 7)}`,
      name: f.name,
      size: f.size,
      type: f.type,
      url: f.type.startsWith("image/") ? URL.createObjectURL(f) : undefined,
      state: "done",
    }));
    setFiles((prev) => [...prev, ...added]);
  };
  const removeFile = (id: string) => {
    setFiles((prev) => {
      const gone = prev.find((f) => f.id === id);
      if (gone?.url?.startsWith("blob:")) URL.revokeObjectURL(gone.url);
      return prev.filter((f) => f.id !== id);
    });
    areaRef.current?.focus();
  };
  const pick = (accept: string) => {
    const input = fileRef.current;
    if (!input) return;
    input.accept = accept;
    input.click();
  };

  /* ---- sending ---- */
  const submit = (e: Parameters<NonNullable<FormHTMLAttributes<HTMLFormElement>["onSubmit"]>>[0]) => {
    e.preventDefault();
    onSubmit?.(e);
    if (!canSend) return;
    onSend?.({ text: text.trim(), attachments: files, connectors: linked, model: current });
    setText("");
    setFiles([]);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend) formRef.current?.requestSubmit();
    }
  };

  const primary: "stop" | "listening" | "send" | "voice" = loading ? "stop" : isListening ? "listening" : hasContent ? "send" : "voice";
  const primaryLabel = { stop: "Stop the answer", listening: "Finish listening", send: "Send", voice: "Start voice mode" }[primary];
  const morph = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { opacity: 0, scale: 0.5, filter: "blur(3px)" }, animate: { opacity: 1, scale: 1, filter: "blur(0px)" }, exit: { opacity: 0, scale: 0.5, filter: "blur(3px)" } };

  return (
    <form
      ref={formRef}
      data-slot="chat-input"
      data-listening={isListening || undefined}
      data-offscreen={!inView || undefined}
      data-tall={tall || undefined}
      aria-disabled={disabled || undefined}
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === "Escape" && isListening) {
          e.preventDefault();
          stopListening();
        }
      }}
      className={cn("group/composer relative isolate w-full max-w-[38rem] min-w-0 rounded-[24px]", className)}
      {...props}
    >
      <span aria-hidden className="ci-bloom" />
      <span aria-hidden className={cn("absolute inset-0 -z-[1] rounded-[inherit] border border-border bg-muted transition-colors duration-250", isListening && "border-transparent")} />
      <span aria-hidden className="ci-ring" />

      <div className={cn("flex flex-col p-1.5", disabled && "opacity-55")}>
        {children}
        <AnimatePresence initial={false}>
          {(files.length > 0 || linked.length > 0) && (
            <motion.div
              key="chips"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: reduced ? 0 : DUR.base, ease: EASE }}
              className="overflow-hidden"
            >
              <div className="flex flex-col gap-1.5 px-1 pt-1 pb-1.5">
                {files.length > 0 && (
                  <AttachmentGroup layout="row" aria-label="Attachments">
                    {files.map((f) => (
                      <AttachmentFile
                        key={f.id}
                        size="sm"
                        name={f.name}
                        src={f.url}
                        state={f.state ?? "done"}
                        progress={f.progress}
                        bytes={f.size}
                        onRemove={disabled ? undefined : () => removeFile(f.id)}
                        className="max-w-56 bg-background"
                      />
                    ))}
                  </AttachmentGroup>
                )}
                {linked.length > 0 && (
                  <div className="flex flex-wrap gap-1.5" aria-label="Connectors">
                    {linked.map((c) => (
                      <span key={c} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-background ps-2 pe-1 text-xs text-foreground k-raise">
                        <IntegrationLogo name={c} size={14} />
                        {CONNECTOR_LABEL[c] ?? c}
                        <button
                          type="button"
                          aria-label={`Disconnect ${CONNECTOR_LABEL[c] ?? c}`}
                          disabled={disabled}
                          onClick={() => setLinked((l) => l.filter((x) => x !== c))}
                          className="grid size-5 place-items-center rounded-full text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30"
                        >
                          <X weight="bold" className="size-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div ref={deckRef} className={cn("relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-x-1", tall && "gap-y-1.5")}>
          {/* Measures the text on one line, to know when the toolbar should move under it. */}
          <span aria-hidden className="pointer-events-none invisible absolute start-0 top-0 size-0 overflow-hidden">
            <span ref={measureRef} className="inline-block text-base leading-6 whitespace-pre">
              {text.split("\n")[0] || placeholder}
            </span>
          </span>
          <input ref={fileRef} type="file" multiple tabIndex={-1} className="hidden" onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }} />

          <Menu.Root modal={false}>
            <Menu.Trigger asChild disabled={disabled || isListening}>
              <button ref={plusRef} type="button" aria-label="Add files and more" data-sound="open" className={cn(ghostIcon, "col-start-1 row-start-1", tall && "row-start-2")}>
                <Plus weight="bold" className="size-[18px]" />
              </button>
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content side="top" align="start" sideOffset={8} className={menuContent} onCloseAutoFocus={(e) => e.preventDefault()}>
                <Menu.Item className={menuItem} data-sound="select" onSelect={() => pick("")}>
                  <Paperclip />
                  Add files
                </Menu.Item>
                <Menu.Item className={menuItem} data-sound="select" onSelect={() => pick("image/*")}>
                  <Camera />
                  Photos
                </Menu.Item>
                <Menu.Separator className="mx-1 my-1 h-px bg-border-faint" />
                <Menu.Sub>
                  <Menu.SubTrigger className={cn(menuItem, "data-[state=open]:bg-accent")}>
                    <Plugs />
                    Connectors
                    <ChevronDown className="ms-auto -rotate-90" />
                  </Menu.SubTrigger>
                  <Menu.Portal>
                    <Menu.SubContent sideOffset={6} className={menuContent}>
                      {connectors.map((c) => (
                        <Menu.CheckboxItem
                          key={c}
                          className={menuItem}
                          data-sound="select"
                          checked={linked.includes(c)}
                          onSelect={(e) => e.preventDefault()}
                          onCheckedChange={(on) => setLinked((l) => (on ? [...l, c] : l.filter((x) => x !== c)))}
                        >
                          <IntegrationLogo name={c} size={16} />
                          {CONNECTOR_LABEL[c] ?? c}
                          <Menu.ItemIndicator className="ms-auto">
                            <Check weight="bold" className="size-3.5 text-foreground!" />
                          </Menu.ItemIndicator>
                        </Menu.CheckboxItem>
                      ))}
                    </Menu.SubContent>
                  </Menu.Portal>
                </Menu.Sub>
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>

          <div className={cn("col-start-2 row-start-1 min-w-0", tall && "col-span-3 col-start-1")}>
            {isListening ? (
              <div className="flex h-9 min-w-0 items-center gap-3 ps-2 pe-1" role="status" aria-live="polite">
                <span className={cn("shrink-0 text-sm text-muted-foreground", !reduced && "k-shimmer-text")}>{source === "mic" ? "Dictating" : "Listening"}</span>
                <span aria-hidden className="flex h-6 min-w-0 flex-1 items-center justify-center gap-[3px] overflow-hidden">
                  {Array.from({ length: BARS }, (_, i) => (
                    <span
                      key={i}
                      ref={(el) => {
                        barsRef.current[i] = el;
                      }}
                      className="h-full w-[3px] shrink-0 origin-center rounded-full bg-foreground/70"
                      style={{ transform: `scaleY(${reduced ? 0.25 + 0.5 * Math.sin((Math.PI * i) / (BARS - 1)) : 0.12})` }}
                    />
                  ))}
                </span>
              </div>
            ) : (
              <textarea
                ref={areaRef}
                rows={1}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={onKeyDown}
                onPaste={(e) => {
                  if (!e.clipboardData.files.length) return;
                  e.preventDefault();
                  addFiles(e.clipboardData.files);
                }}
                placeholder={placeholder}
                aria-label="Message the agent"
                disabled={disabled}
                dir="auto"
                className={cn(
                  "block max-h-40 min-h-9 w-full resize-none bg-transparent py-1.5 ps-1 pe-2 text-base leading-6 text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed",
                  tall && "px-2.5",
                )}
              />
            )}
          </div>

          <div ref={rightRef} className={cn("col-start-3 row-start-1 flex shrink-0 items-center gap-0.5", tall && "row-start-2")}>
            <AnimatePresence initial={false}>
              {!isListening && (
                <motion.div key="model" initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} exit={{ opacity: 0, width: 0 }} transition={{ duration: reduced ? 0 : DUR.base, ease: EASE }} className="-m-[3px] overflow-hidden p-[3px]">
                  <Menu.Root modal={false}>
                    <Menu.Trigger asChild disabled={disabled}>
                      <button
                        type="button"
                        aria-label={`Model: ${current}`}
                        data-sound="open"
                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full ps-3 pe-2 text-sm whitespace-nowrap text-muted-foreground outline-none transition-colors duration-150 hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 disabled:pointer-events-none disabled:opacity-40 data-[state=open]:bg-foreground/[0.06] data-[state=open]:text-foreground"
                      >
                        {current}
                        <ChevronDown weight="bold" className="size-3.5" />
                      </button>
                    </Menu.Trigger>
                    <Menu.Portal>
                      <Menu.Content side="top" align="end" sideOffset={8} className={menuContent} onCloseAutoFocus={(e) => e.preventDefault()}>
                        <Menu.Label className="px-2 pt-1.5 pb-1 font-mono text-[11px] tracking-wide text-tertiary uppercase">Model</Menu.Label>
                        <Menu.RadioGroup value={current} onValueChange={setModel}>
                          {models.map((m) => (
                            <Menu.RadioItem key={m} value={m} className={menuItem} data-sound="select">
                              {m}
                              <Menu.ItemIndicator className="ms-auto">
                                <Check weight="bold" className="size-3.5 text-foreground!" />
                              </Menu.ItemIndicator>
                            </Menu.RadioItem>
                          ))}
                        </Menu.RadioGroup>
                      </Menu.Content>
                    </Menu.Portal>
                  </Menu.Root>
                </motion.div>
              )}
            </AnimatePresence>

            <button
              type="button"
              onClick={toggleMic}
              disabled={disabled || (isListening && source === "voice")}
              aria-label={isListening && source === "mic" ? "Stop dictating" : "Dictate"}
              aria-pressed={isListening && source === "mic"}
              title={isListening && source === "mic" ? "Stop dictating" : "Dictate"}
              data-sound={isListening && source === "mic" ? "toggleOff" : "toggleOn"}
              className={cn(ghostIcon, isListening && source === "mic" && "bg-foreground/[0.08] text-foreground")}
            >
              <Mic weight={isListening && source === "mic" ? "fill" : "regular"} className="size-[18px]" />
            </button>

            <button
              type={primary === "send" ? "submit" : "button"}
              aria-label={primaryLabel}
              title={primaryLabel}
              disabled={disabled || (primary === "send" && !canSend)}
              data-sound={primary === "send" ? "swoosh" : "tap"}
              onClick={primary === "send" ? undefined : primary === "stop" ? onStop : primary === "listening" ? stopListening : startVoice}
              className="inline-grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground k-raise outline-none transition-[background-color,transform,opacity] duration-150 hover:bg-primary-hover focus-visible:ring-3 focus-visible:ring-ring/30 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-40 motion-reduce:active:scale-100"
            >
              <AnimatePresence initial={false} mode="popLayout">
                <motion.span key={primary} className="grid place-items-center" {...morph} transition={{ duration: DUR.fast, ease: EASE }}>
                  {primary === "stop" ? (
                    <Square weight="fill" className="size-3.5" />
                  ) : primary === "listening" ? (
                    <Check weight="bold" className="size-[18px]" />
                  ) : primary === "send" ? (
                    <ArrowUp weight="bold" className="size-[18px]" />
                  ) : (
                    <Waveform weight="bold" className="size-[18px]" />
                  )}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {micNote && (
          <motion.p
            key="note"
            role="status"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: DUR.base, ease: EASE }}
            className="absolute inset-x-3 top-full mt-2 flex items-center gap-1.5 text-[13px] text-muted-foreground"
          >
            <Mic className="size-3.5 shrink-0 text-warning" />
            <span className="min-w-0">{micNote}</span>
          </motion.p>
        )}
      </AnimatePresence>
      <span className="sr-only" aria-live="polite">
        {files.length ? `${files.length} attachment${files.length === 1 ? "" : "s"}, ${formatBytes(files.reduce((n, f) => n + f.size, 0))}` : ""}
      </span>
    </form>
  );
});
