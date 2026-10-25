// Under each reply: copy, rate it, or hear it in the agent's voice.
import { useEffect, useState } from "react";
import type { BotSummary } from "@shipwith/core";
import { Check, Copy, Pause, ThumbsDown, ThumbsUp, Volume2, type IconComponent } from "@/components/icons";
import { cn } from "@/lib/utils";
import { actions, toast } from "../../lib/store";

/** Markdown out, plain words in (for read-aloud). */
const plain = (md: string) => md.replace(/```[\s\S]*?```/g, " code block ").replace(/[*_`#>|-]+/g, " ").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();

let speaking: string | null = null;

export function speak(text: string, bot: Pick<BotSummary, "voice" | "language">, id: string, onEnd: () => void): boolean {
  if (!("speechSynthesis" in window)) {
    toast("This browser can't read aloud", "err");
    return false;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(plain(text));
  const voice = speechSynthesis.getVoices().find((v) => v.name === bot.voice?.name);
  if (voice) u.voice = voice;
  if (bot.language && bot.language !== "auto") u.lang = bot.language;
  u.rate = bot.voice?.rate ?? 1;
  u.onend = u.onerror = () => {
    if (speaking === id) speaking = null;
    onEnd();
  };
  speaking = id;
  speechSynthesis.speak(u);
  return true;
}

function Act({ icon: Icon, label, on, onClick }: { icon: IconComponent; label: string; on?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={on} title={label} className={cn("flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-accent hover:text-foreground", on ? "text-foreground" : "text-muted-foreground")}>
      <Icon size={14} weight={on ? "fill" : "regular"} />
    </button>
  );
}

export function MessageActions({ bot, entryId, text, feedback, className }: { bot: BotSummary; entryId: string; text: string; feedback?: "up" | "down" | null; className?: string }) {
  const [copied, setCopied] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => () => void (speaking === entryId && speechSynthesis.cancel()), [entryId]);
  const copy = () =>
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    });
  const rate = (v: "up" | "down") => actions.setFeedback(bot.id, entryId, feedback === v ? null : v);
  const read = () => {
    if (playing) {
      speechSynthesis.cancel();
      setPlaying(false);
    } else if (speak(text, bot, entryId, () => setPlaying(false))) setPlaying(true);
  };
  return (
    <div className={cn("flex items-center gap-0.5", className)}>
      <Act icon={copied ? Check : Copy} label={copied ? "Copied" : "Copy"} onClick={copy} />
      <Act icon={ThumbsUp} label="Helpful response" on={feedback === "up"} onClick={() => rate("up")} />
      <Act icon={ThumbsDown} label="Unhelpful response" on={feedback === "down"} onClick={() => rate("down")} />
      <Act icon={playing ? Pause : Volume2} label={playing ? "Stop reading" : "Read aloud"} on={playing} onClick={read} />
    </div>
  );
}
