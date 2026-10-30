// In the Mac app only: the first time you're signed in, offer to make this Mac a runner. Yes
// registers a runner with your sign-in and hands its credential to the app, which keeps it in the
// Keychain and starts the runner; it stays online from the menu bar.
import { useEffect, useState } from "react";
import { Laptop } from "@/components/icons";
import { api } from "../lib/api";
import { declineRunner, desktop, runnerDeclined } from "../lib/desktop";
import { toast } from "../lib/store";
import { Modal } from "./controls";

export function DesktopRunnerPrompt() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!desktop || runnerDeclined()) return;
    let live = true;
    void desktop.runner.status().then((s) => live && setOpen(s.state === "unpaired" || s.state === "revoked"));
    return () => {
      live = false;
    };
  }, []);

  const pair = async () => {
    setBusy(true);
    try {
      const cred = await api.registerRunner(desktop!.hostname, desktop!.platform);
      await desktop!.runner.pair(cred);
      setOpen(false);
      toast("This Mac now runs your agents. It stays on from the menu bar.", "ok");
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };
  const later = () => {
    declineRunner();
    setOpen(false);
  };

  return (
    <Modal open={open} onClose={later} title="Use this Mac for your agents?" width={460}>
      <div className="flex gap-3.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
          <Laptop size={20} />
        </span>
        <p className="text-[14.5px] leading-relaxed text-muted-foreground">
          Your agents can run Claude Code, Codex and the other CLIs installed on {desktop?.hostname ?? "this Mac"}, signed in with your own plans. shipwith keeps this Mac online from the menu bar, even with the window closed.
        </p>
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <button className="btn btn-ghost" onClick={later}>
          Not now
        </button>
        <button className="btn btn-primary" disabled={busy} onClick={pair}>
          Use this Mac
        </button>
      </div>
    </Modal>
  );
}
