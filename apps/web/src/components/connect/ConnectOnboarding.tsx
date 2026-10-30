// First run's "Connect your intelligence" (03-connect-ux.md §7): an account with nothing connected
// sees the add wizard's Source step once, with "Skip for now". Picking a source continues in
// Settings → Models. In the Mac app the subscription cards already say what this Mac has
// ("Found · signed in as …"), so connecting is one click.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useConnections } from "../../lib/connections";
import { Modal } from "../controls";
import { SourceStep } from "../settings/models/AddConnectionWizard";

const SKIPPED = "shipwith.onboarding.models";

const skipped = () => {
  try {
    return localStorage.getItem(SKIPPED) === "1";
  } catch {
    return true;
  }
};

export function ConnectOnboarding() {
  const { connections } = useConnections();
  const navigate = useNavigate();
  const [closed, setClosed] = useState(skipped);
  const close = () => {
    setClosed(true);
    try {
      localStorage.setItem(SKIPPED, "1");
    } catch {
      // storage unavailable: it asks again next visit
    }
  };
  const open = !closed && connections !== null && connections.length === 0;
  return (
    <Modal open={open} onClose={close} title="Connect your intelligence" width={680}>
      <div className="space-y-4">
        <p className="text-[13.5px] text-foreground-2">Your agents think with the models you bring: your Claude or ChatGPT plan through your own machine, or an API key. You can add more later in Settings → Models.</p>
        <SourceStep
          compact
          onPick={(s) => {
            close();
            navigate(`/app/settings/models/new?source=${encodeURIComponent(s.driverId)}`);
          }}
        />
        <div className="flex justify-end">
          <Button variant="ghost" onClick={close}>
            Skip for now
          </Button>
        </div>
      </div>
    </Modal>
  );
}
