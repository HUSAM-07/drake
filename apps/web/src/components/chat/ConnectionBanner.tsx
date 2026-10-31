// The in-chat recovery banner (03-connect-ux.md §7, T3 Code's ProviderStatusBanner): when the
// connection a bot runs on is signed out, limited, offline or missing its CLI, say so above the
// composer with the one thing that fixes it. Sign-in happens right here, in the shared flow.
// Dismissal is keyed to the status, so a new failure shows again.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { BotSummary } from "@shipwith/core";
import { X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { useConnections, useThisRunnerId } from "../../lib/connections";
import { botSelection, needsRecovery, recoveryText, statusKey, statusView } from "../../lib/connections.logic";
import { ConnectionAuth } from "../connect/ConnectionAuth";
import { Modal } from "../controls";
import { CommandChip } from "../settings/models/parts";

const DISMISSED = "shipwith.recovery.dismissed";

function dismissed(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(DISMISSED) ?? "[]") as string[];
  } catch {
    return [];
  }
}

export function ConnectionBanner({ bot }: { bot: BotSummary }) {
  const { connections, runners } = useConnections();
  const thisRunnerId = useThisRunnerId();
  const navigate = useNavigate();
  const [hidden, setHidden] = useState(dismissed);
  const [signingIn, setSigningIn] = useState(false);
  const id = botSelection(bot, connections ?? [])[0]?.connectionId;
  const conn = connections?.find((c) => c.id === id);
  if (!conn) return null;
  const v = statusView(conn, { runners, now: Date.now(), thisRunnerId });
  const key = statusKey(conn, v);
  if (!needsRecovery(v) || hidden.includes(key)) return null;
  const dismiss = () => {
    const next = [...hidden, key];
    setHidden(next);
    try {
      sessionStorage.setItem(DISMISSED, JSON.stringify(next));
    } catch {
      // storage unavailable: dismissed until this view unmounts
    }
  };
  const a = v.action;
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-card py-2 pr-2 pl-4 text-[13px] ring-1 ring-border">
      <span className="h-2 w-2 shrink-0 rounded-full bg-flare" aria-hidden />
      <span className="min-w-0 flex-1 text-foreground-2">
        <span className="font-medium text-foreground">{recoveryText(conn, v)}</span>
        {v.kind === "limited" && <span className="text-muted-foreground"> · switch models below, or wait for the reset</span>}
      </span>
      {a && (a.kind === "copy" || a.kind === "install") ? (
        <CommandChip command={a.command} />
      ) : a && (a.kind === "sign_in" || a.kind === "replace_key") ? (
        <Button size="sm" onClick={() => setSigningIn(true)}>
          {a.label}
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={() => navigate(`/app/settings/models/${conn.id}`)}>
          Open settings
        </Button>
      )}
      <Button variant="ghost" size="icon-sm" className="rounded-full text-muted-foreground" onClick={dismiss} aria-label="Dismiss">
        <X />
      </Button>
      <Modal open={signingIn} onClose={() => setSigningIn(false)} title={`Sign in to ${conn.label}`} width={480}>
        {signingIn && <ConnectionAuth connection={conn} autoStart onSucceeded={() => setTimeout(() => setSigningIn(false), 900)} />}
      </Modal>
    </div>
  );
}
