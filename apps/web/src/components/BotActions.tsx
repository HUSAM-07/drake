// What you can do to an agent from anywhere it appears (the sidebar row, the chat header, the side
// panel): pin, mark read, archive (hide and pause its routines and heartbeat), clear its chat, delete
// it. The destructive two confirm in a dialog first; each action says what happened in a toast.
import type { BotSummary } from "@shipwith/core";
import { useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Archive, Check, Pin, Trash2, X } from "@/components/icons";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { api, ApiError } from "../lib/api";
import { actions, toast } from "../lib/store";

type Confirm = "clear" | "delete" | null;

export function useBotActions(bot: BotSummary) {
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const viewing = pathname === `/app/bot/${bot.id}` || pathname.startsWith(`/app/bot/${bot.id}/`);

  const update = async (patch: Partial<BotSummary>, done: string) => {
    try {
      actions.upsertBot(await api.updateBot(bot.id, patch));
      toast(done);
    } catch (err) {
      toast((err as Error).message, "err");
    }
  };

  const run = async (what: Exclude<Confirm, null>) => {
    setBusy(true);
    try {
      if (what === "clear") {
        await api.clearMessages(bot.id);
        toast(`Cleared your chat with ${bot.name}`);
      } else {
        await api.deleteBot(bot.id);
        actions.removeBot(bot.id);
        if (viewing) navigate("/app", { replace: true });
        toast(`Deleted ${bot.name}`);
      }
      setConfirm(null);
    } catch (err) {
      toast(err instanceof ApiError && err.status === 409 ? (err.detail ?? "Stop the current run first.") : (err as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const items = (
    <>
      <DropdownMenuItem onSelect={() => update({ pinned: !bot.pinned }, bot.pinned ? `Unpinned ${bot.name}` : `Pinned ${bot.name}`)} className="gap-2.5 rounded-lg py-2 text-[14px]">
        <Pin size={16} /> {bot.pinned ? "Unpin" : "Pin"}
      </DropdownMenuItem>
      {(bot.unread > 0) && (
        <DropdownMenuItem onSelect={() => actions.markRead(bot.id)} className="gap-2.5 rounded-lg py-2 text-[14px]">
          <Check size={16} /> Mark as read
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        onSelect={() => update({ hidden: !bot.hidden }, bot.hidden ? `${bot.name} is back` : `Archived ${bot.name}: its routines and heartbeat are paused`)}
        className="gap-2.5 rounded-lg py-2 text-[14px]"
      >
        <Archive size={16} /> {bot.hidden ? "Unarchive" : "Archive"}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => setConfirm("clear")} className="gap-2.5 rounded-lg py-2 text-[14px]">
        <X size={16} /> Clear chat…
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => setConfirm("delete")} variant="destructive" className="gap-2.5 rounded-lg py-2 text-[14px]">
        <Trash2 size={16} /> Delete agent…
      </DropdownMenuItem>
    </>
  );

  const copy: Record<Exclude<Confirm, null>, { title: string; body: ReactNode; action: string }> = {
    clear: {
      title: `Clear your chat with ${bot.name}?`,
      body: "Every message in this conversation is removed for good. Its memory, skills, routines and run history stay.",
      action: "Clear chat",
    },
    delete: {
      title: `Delete ${bot.name}?`,
      body: "The agent, its conversation, memory and routines are removed for good. Archive it instead to keep them.",
      action: "Delete agent",
    },
  };

  const dialogs = (
    <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && !busy && setConfirm(null)}>
      {confirm && (
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{copy[confirm].title}</AlertDialogTitle>
            <AlertDialogDescription>{copy[confirm].body}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                void run(confirm);
              }}
            >
              {busy ? "Working…" : copy[confirm].action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );

  return { items, dialogs, confirm: setConfirm, update };
}
