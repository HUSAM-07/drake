// The chat header's Share button: the conversation's thread ID, which people quote when they
// report a problem so support can find this conversation, and a Markdown copy of the chat (headed
// with the same ID). The ID is asked for each time the popover opens: a chat nobody shares never
// mints one, and a cleared chat shows its new ID.
import { useEffect, useState } from "react";
import { Check, Copy, Share } from "@/components/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "../../lib/api";
import { toast } from "../../lib/store";

export function copyThreadId(id: string): Promise<void> {
  return navigator.clipboard.writeText(id).then(() => toast("Thread ID copied"));
}

export function ShareMenu({ botId, conversation, className }: { botId: string; conversation: () => string; className: string }) {
  const [open, setOpen] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    let live = true;
    api.threadId(botId).then(
      (r) => live && setThreadId(r.id),
      () => live && toast("Couldn't load the thread ID", "err"),
    );
    return () => {
      live = false;
    };
  }, [open, botId]);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);

  const copyId = () => threadId && copyThreadId(threadId).then(() => setCopied(true));
  const copyConversation = () => {
    const md = conversation();
    if (!md.trim()) return toast("Nothing to copy yet");
    const head = threadId ? `Thread ID: ${threadId}\n\n` : "";
    navigator.clipboard.writeText(head + md).then(() => toast("Conversation copied"));
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button type="button" className={className} aria-label="Share">
              <Share size={17} />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Share</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" sideOffset={6} className="w-[288px] gap-0 rounded-2xl p-1.5">
        <div className="px-2.5 pt-2 pb-2.5">
          <div className="text-[12px] text-muted-foreground">Thread ID</div>
          <button
            type="button"
            onClick={copyId}
            disabled={!threadId}
            aria-label={threadId ? `Copy thread ID ${threadId}` : "Loading thread ID"}
            className="mt-1.5 flex w-full items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2 text-left font-mono text-[13px] tracking-[0.02em] text-foreground transition-colors hover:bg-secondary disabled:text-muted-foreground"
          >
            <span className="truncate">{threadId ?? "thr_··········"}</span>
            {copied ? <Check size={15} className="shrink-0" /> : <Copy size={15} className="shrink-0 text-muted-foreground" />}
          </button>
          <p className="mt-2 text-[12px] leading-snug text-muted-foreground">Quote it when you report a problem so we can find this chat. It gives no one access.</p>
        </div>
        <div className="mx-1 h-px bg-border" />
        <button type="button" onClick={copyConversation} className="mt-1 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px] transition-colors hover:bg-accent">
          <Copy size={16} className="text-muted-foreground" /> Copy conversation
        </button>
      </PopoverContent>
    </Popover>
  );
}
