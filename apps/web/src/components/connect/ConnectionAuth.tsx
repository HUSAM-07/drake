// The one sign-in flow (03-connect-ux.md §3): renders the server-owned AuthFlow for a connection,
// whatever the vendor: a key form (credentials), a vendor page (browser, with a paste-back for
// callbacks that don't load), a device code, or the vendor's own CLI login in a terminal on the
// machine where it runs. Used by the connection's detail page, the add wizard, onboarding and the
// chat's recovery banner, never reimplemented. We never see subscription credentials: the
// vendor's CLI keeps them.
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import type { AuthFlow } from "@shipwith/core";
import { Check, Copy, ExternalLink, Eye, EyeOff, Terminal } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { api, followAuthFlow, type ConnectionView } from "../../lib/api";
import { connectionsStore, useConnections, useThisRunnerId } from "../../lib/connections";
import { hostLabel, vendorLabel } from "../../lib/connections.logic";
import { toast } from "../../lib/store";
import { Thinking } from "../ui";
import { authButton, callbackCode, credentialsPayload, credentialsReady, flowError, isActive, isOptional, phaseCopy } from "./ConnectionAuth.logic";

const TerminalView = lazy(() => import("../computer/TerminalView"));

const copy = (text: string) => navigator.clipboard?.writeText(text).then(() => toast("Copied"), () => {});

export function ConnectionAuth({ connection, autoStart = false, onSucceeded }: { connection: ConnectionView; autoStart?: boolean; onSucceeded?: (flow: AuthFlow) => void }) {
  const [flow, setFlow] = useState<AuthFlow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const api_ = connection.family === "api";
  const signedIn = connection.status?.auth === "authenticated";
  const vendor = vendorLabel(connection);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      setFlow((await api.startAuth(connection.id)).flow);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const act = async (action: "complete" | "cancel", payload?: Record<string, unknown>) => {
    if (!flow) return;
    setBusy(true);
    setError(null);
    try {
      setFlow((await api.actOnAuth(connection.id, flow.id, action, payload)).flow);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (autoStart && !started.current) {
      started.current = true;
      void start();
    }
  }, [autoStart]); // eslint-disable-line react-hooks/exhaustive-deps

  // Flows that wait on the outside world (a browser tab, a terminal, the runner's next probe) are
  // followed live; a key form moves only when it's sent.
  const following = isActive(flow) && flow!.interaction?.kind !== "credentials";
  useEffect(() => {
    if (!following || !flow) return;
    const ctl = new AbortController();
    void followAuthFlow(connection.id, flow.id, (f) => setFlow((cur) => (cur && cur.id === f.id ? f : cur)), ctl.signal);
    return () => ctl.abort();
  }, [following, flow?.id, connection.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const succeeded = flow?.phase === "succeeded";
  useEffect(() => {
    if (!succeeded || !flow) return;
    void connectionsStore.refresh();
    onSucceeded?.(flow);
  }, [succeeded]); // eslint-disable-line react-hooks/exhaustive-deps

  const button = authButton(flow, signedIn);
  const label = { sign_in: api_ ? "Add key" : "Sign in", cancel: "Cancel", try_again: "Try again", change_account: api_ ? "Replace key" : "Change account" }[button];
  const line = phaseCopy(flow);
  const problem = error ?? flowError(flow);
  const showLine = !!line && flow?.phase !== "failed" && !(flow?.phase === "waiting" && flow.interaction?.kind === "credentials");

  return (
    <div className="space-y-3" data-testid="connection-auth">
      {flow?.phase !== "waiting" || flow.interaction?.kind !== "credentials" ? (
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 text-[13.5px]" aria-live="polite">
            {showLine ? (
              succeeded ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <Check size={14} weight="bold" className="text-success" /> {line}
                </span>
              ) : isActive(flow) ? (
                <Thinking label={line} />
              ) : (
                <span className="text-muted-foreground">{line}</span>
              )
            ) : !flow && !problem ? (
              <span className="text-muted-foreground">{signedIn ? (api_ ? "Connected." : `Signed in to ${vendor}.`) : api_ ? `Add your ${vendor} key.` : `Sign in with your own ${vendor} account. shipwith never sees it.`}</span>
            ) : null}
          </div>
          <Button
            type="button"
            variant={button === "cancel" ? "ghost" : button === "change_account" ? "outline" : "default"}
            size="sm"
            disabled={busy && button !== "cancel"}
            onClick={() => (button === "cancel" ? act("cancel") : start())}
          >
            {label}
          </Button>
        </div>
      ) : null}

      {problem && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-[13px] text-destructive">
          {problem}
        </p>
      )}

      {flow && isActive(flow) && flow.interaction?.kind === "credentials" && (
        <CredentialsForm fields={flow.interaction.fields} vendor={vendor} checking={flow.phase === "verifying" || busy} onCancel={() => act("cancel")} onSubmit={(values) => act("complete", values)} />
      )}
      {flow && isActive(flow) && flow.interaction?.kind === "browser" && <BrowserStep url={flow.interaction.url} paste={!!flow.interaction.acceptsCallbackPaste} busy={busy} onCode={(code) => act("complete", { code })} />}
      {flow && isActive(flow) && flow.interaction?.kind === "device_code" && <DeviceCode code={flow.interaction.code} url={flow.interaction.url} vendor={vendor} />}
      {flow && isActive(flow) && flow.interaction?.kind === "terminal" && <TerminalStep connection={connection} command={flow.interaction.command} busy={busy} onDone={() => act("complete")} />}
    </div>
  );
}

/** A credentials interaction's fields (also the add wizard's key step, so there's one form). `onCancel` absent: no Cancel. */
export function CredentialsForm({ fields, vendor, checking, onSubmit, onCancel, submitLabel = "Connect" }: { fields: { id: string; label: string; secret: boolean; placeholder?: string }[]; vendor: string; checking: boolean; onSubmit: (v: Record<string, string>) => void; onCancel?: () => void; submitLabel?: string }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (credentialsReady(fields, values) && !checking) onSubmit(credentialsPayload(fields, values));
  };
  return (
    <form className="space-y-3" onSubmit={submit} aria-label={`${vendor} credentials`}>
      {fields.map((f, i) => (
        <div key={f.id} className="space-y-1.5">
          <Label htmlFor={`cred-${f.id}`} className="text-[13px]">
            {f.label}
          </Label>
          <div className="relative">
            <Input
              id={`cred-${f.id}`}
              autoFocus={i === 0}
              type={f.secret && !shown[f.id] ? "password" : "text"}
              inputMode={f.id === "baseUrl" ? "url" : undefined}
              autoComplete="off"
              spellCheck={false}
              placeholder={f.placeholder}
              required={!isOptional(f.label)}
              value={values[f.id] ?? ""}
              onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}
              className={cn("h-10 font-mono text-[12.5px]", f.secret && "pr-10")}
            />
            {f.secret && (
              <button type="button" onClick={() => setShown((s) => ({ ...s, [f.id]: !s[f.id] }))} aria-label={shown[f.id] ? `Hide ${f.label}` : `Show ${f.label}`} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground">
                {shown[f.id] ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            )}
          </div>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={!credentialsReady(fields, values) || checking}>
          {checking ? "Checking the key…" : submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <span className="ml-auto text-[12px] text-muted-foreground">Encrypted at rest.</span>
      </div>
    </form>
  );
}

function BrowserStep({ url, paste, busy, onCode }: { url: string; paste: boolean; busy: boolean; onCode: (code: string) => void }) {
  const [pasted, setPasted] = useState("");
  const code = callbackCode(pasted);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <a href={url} target="_blank" rel="noreferrer">
            <ExternalLink /> Open sign-in
          </a>
        </Button>
        <Button type="button" variant="outline" onClick={() => copy(url)}>
          <Copy /> Copy link
        </Button>
      </div>
      {paste && (
        <form
          className="space-y-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (code) onCode(code);
          }}
        >
          <Label htmlFor="callback-paste" className="text-[12.5px] font-normal text-muted-foreground">
            If the last page doesn't load, paste its address here
          </Label>
          <div className="flex gap-2">
            <Input id="callback-paste" value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="https://…" className="h-9 font-mono text-[12px]" autoComplete="off" />
            <Button type="submit" variant="outline" disabled={!code || busy}>
              Continue
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

function DeviceCode({ code, url, vendor }: { code: string; url: string; vendor: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-muted px-4 py-3">
      <span className="font-mono text-[22px] font-semibold tracking-[0.12em]">{code}</span>
      <Button type="button" variant="ghost" size="icon-sm" onClick={() => copy(code)} aria-label="Copy code">
        <Copy />
      </Button>
      <Button asChild size="sm" className="ml-auto">
        <a href={url} target="_blank" rel="noreferrer">
          Open {vendor} <ExternalLink />
        </a>
      </Button>
    </div>
  );
}

/**
 * The vendor's own login. On the cloud computer it runs in an embedded terminal with the command
 * typed but not run; on a runner, the user runs it there (the runner's next probe notices).
 */
function TerminalStep({ connection, command, busy, onDone }: { connection: ConnectionView; command: string; busy: boolean; onDone: () => void }) {
  const { runners } = useConnections();
  const thisMac = useThisRunnerId();
  const where = hostLabel(connection, runners, thisMac);
  if (connection.host === "computer") {
    return (
      <div className="space-y-2">
        <p className="text-[12.5px] text-muted-foreground">Check the command, then press Enter.</p>
        <div className="overflow-hidden rounded-xl ring-1 ring-border">
          <Suspense fallback={<div className="h-56 bg-card" />}>
            <TerminalView typed={command} compact />
          </Suspense>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3 rounded-2xl bg-muted p-3">
      <p className="text-[13px] text-foreground-2">
        In a terminal on <span className="font-medium text-foreground">{where === "Any of my machines" ? "the machine your runner is on" : where}</span>, run:
      </p>
      <button type="button" onClick={() => copy(command)} aria-label={`Copy ${command}`} className="flex w-full items-center gap-2 rounded-xl bg-background px-3 py-2.5 text-left font-mono text-[13px] ring-1 ring-border transition-colors hover:bg-accent">
        <Terminal size={14} className="shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{command}</span>
        <Copy size={14} className="shrink-0 text-muted-foreground" />
      </button>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onDone}>
          I've signed in
        </Button>
        <span className="text-[12px] text-muted-foreground">We'll also notice on our own.</span>
      </div>
    </div>
  );
}
