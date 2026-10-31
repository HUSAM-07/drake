// Add a connection (03-connect-ux.md §4), three steps: Source (what to connect), Account (its name,
// colour, and where it runs or its key), Check (the shared sign-in flow until it's done, then a
// summary and "Use it for…" toggles that write roles). Steps are clickable once reached. The
// Source step is also onboarding's "Connect your intelligence".
import { useEffect, useMemo, useState } from "react";
import { credentialFields, type RunnerInfo } from "@shipwith/core";
import { Check, Search } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { api, ApiError, type ConnectionView } from "../../../lib/api";
import { connectionsStore, refreshRoles, useConnectionModels, useConnections, useRoles, useThisRunnerId } from "../../../lib/connections";
import { COLOR_CLASS, CONNECTION_COLORS, redactEmail } from "../../../lib/connections.logic";
import { desktop } from "../../../lib/desktop";
import { startOpenRouterConnect } from "../../../lib/openrouter";
import { toast } from "../../../lib/store";
import { ConnectionAuth, CredentialsForm } from "../../connect/ConnectionAuth";
import { ConnectionTile } from "../../connect/ConnectionMark";
import { RunnerHelp } from "./ConnectionDetail";
import { chainUsing, modelForRole } from "./roles.logic";
import { canOpen, defaultLabel, filterSources, needsRunner, QUICK_ROLES, SOURCES, STEPS, TRADE_OFF, type Source, type Step } from "./wizard.logic";

export function AddConnectionWizard({ go, initialSource }: { go: (path: string) => void; initialSource?: string | null }) {
  const { connections } = useConnections();
  const preset = SOURCES.find((s) => s.driverId === initialSource) ?? null;
  const [step, setStep] = useState<Step>(preset ? "account" : "source");
  const [source, setSource] = useState<Source | null>(preset);
  const [made, setMade] = useState<ConnectionView | null>(null);
  // The list's copy of it, so the Check step sees status changes (a sign-in finishing).
  const connection = (made && connections?.find((c) => c.id === made.id)) ?? made;
  const state = { source, connectionId: made?.id ?? null };

  return (
    <div className="space-y-5">
      <ol className="flex items-center gap-1.5" aria-label="Steps">
        {STEPS.map((s, i) => {
          const on = s.id === step;
          const reachable = canOpen(s.id, state);
          const done = STEPS.findIndex((x) => x.id === step) > i;
          return (
            <li key={s.id} className="flex items-center gap-1.5">
              {i > 0 && <span className="h-px w-4 bg-border sm:w-8" aria-hidden />}
              <button
                type="button"
                disabled={!reachable || on}
                aria-current={on ? "step" : undefined}
                onClick={() => setStep(s.id)}
                className={cn("flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1 text-[13px] transition-colors", on ? "bg-accent font-medium text-foreground" : reachable ? "text-foreground-2 hover:bg-muted" : "text-muted-foreground")}
              >
                <span className={cn("flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-medium tabular-nums", on ? "bg-brand text-brand-foreground" : done ? "bg-foreground text-background" : "bg-muted")}>{done ? <Check size={11} weight="bold" /> : i + 1}</span>
                {s.label}
              </button>
            </li>
          );
        })}
      </ol>

      {step === "source" && (
        <SourceStep
          onPick={(s) => {
            setSource(s);
            setStep("account");
          }}
        />
      )}
      {step === "account" && source && (
        <AccountStep
          key={source.driverId}
          source={source}
          taken={(connections ?? []).map((c) => c.label)}
          onMade={(c) => {
            connectionsStore.upsert(c);
            void refreshRoles();
            setMade(c);
            setStep("check");
          }}
        />
      )}
      {step === "check" && connection && <CheckStep connection={connection} onDone={() => go(`/app/settings/models/${connection.id}`)} />}
    </div>
  );
}

/** The cards, grouped and searchable. `compact`: onboarding's inline version. */
export function SourceStep({ onPick, compact = false }: { onPick: (s: Source) => void; compact?: boolean }) {
  const [q, setQ] = useState("");
  const groups = filterSources(q, { desktop: !!desktop });
  const { runners } = useConnections();
  const thisRunnerId = useThisRunnerId();
  const mac = runners.find((r) => r.id === thisRunnerId) ?? null;
  return (
    <div className="@container space-y-5">
      <label className="flex h-10 items-center gap-2.5 rounded-xl bg-muted px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
        <Search size={16} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a provider" aria-label="Find a provider" className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-foreground outline-none placeholder:text-muted-foreground" />
      </label>
      {groups.map(({ group, sources }) => (
        <section key={group.id} className="space-y-2.5" aria-label={group.title}>
          <div className="flex flex-wrap items-baseline gap-x-2 px-1">
            <h3 className="text-[14px] font-medium whitespace-nowrap">{group.title}</h3>
            <span className="text-[12.5px] text-muted-foreground">{group.note}</span>
          </div>
          <div className={cn("grid gap-2", compact ? "@md:grid-cols-2" : "@md:grid-cols-2 @3xl:grid-cols-3")}>
            {sources.map((s) => (
              <SourceCard key={s.driverId} s={s} found={group.id === "subscription" ? foundOnMac(mac, s) : null} onPick={() => onPick(s)} />
            ))}
          </div>
        </section>
      ))}
      {groups.length === 0 && <p className="py-6 text-center text-[13.5px] text-muted-foreground">Nothing matches "{q}". Any OpenAI-compatible server works through "Any OpenAI-compatible URL".</p>}
      {!q && <p className="px-1 text-[12.5px] text-muted-foreground">{TRADE_OFF}</p>}
    </div>
  );
}

/** In the Mac app: what this Mac's runner found for a subscription ("Claude Code found · signed in as …"). */
function foundOnMac(mac: RunnerInfo | null, s: Source): string | null {
  const a = mac?.agents?.find((x) => x.id === s.driverId);
  if (!a) return null;
  if (!a.installed) return "Not installed on this Mac";
  if (a.auth === "authenticated") return `Found · signed in${a.account?.email ? ` as ${redactEmail(a.account.email)}` : ""}`;
  return "Found on this Mac · signed out";
}

function SourceCard({ s, found, onPick }: { s: Source; found: string | null; onPick: () => void }) {
  return (
    <button type="button" onClick={onPick} className="flex items-center gap-3 rounded-2xl bg-card p-3 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
      <ConnectionTile driverId={s.driverId} size={36} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium">{s.label}</span>
        <span className={cn("block truncate text-[12.5px]", found?.startsWith("Found · signed in") ? "text-brand" : "text-muted-foreground")}>{found ?? s.needs}</span>
      </span>
    </button>
  );
}

function AccountStep({ source, taken, onMade }: { source: Source; taken: string[]; onMade: (c: ConnectionView) => void }) {
  const { runners } = useConnections();
  const thisRunnerId = useThisRunnerId();
  const [label, setLabel] = useState(() => defaultLabel(source, taken));
  const [color, setColor] = useState<string | null>(null);
  const [host, setHost] = useState(() => (thisRunnerId ? `runner:${thisRunnerId}` : "runner:*"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fields = useMemo(() => (source.group === "key" ? credentialFields(source.driverId) : []), [source]);
  // This Mac when there is one, the only runner when there's one, else any of them.
  const onlyRunner = runners.length === 1 ? runners[0].id : null;
  useEffect(() => {
    if (thisRunnerId) setHost(`runner:${thisRunnerId}`);
    else if (onlyRunner) setHost(`runner:${onlyRunner}`);
  }, [thisRunnerId, onlyRunner]);

  const create = async (config?: Record<string, string>) => {
    setBusy(true);
    setError(null);
    try {
      const { connection } = await api.createConnection({ driver: source.driver, flavor: source.flavor, label: label.trim() || undefined, color, ...(needsRunner(source) ? { host } : {}), ...(config ? { config } : {}) });
      onMade(connection);
    } catch (e) {
      setError(e instanceof ApiError && e.code === "unknown_driver" ? `This version of shipwith can't connect ${source.label} yet.` : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <ConnectionTile driverId={source.driverId} color={color} size={40} />
        <div className="min-w-0">
          <p className="text-[15px] font-medium">{source.label}</p>
          <p className="text-[12.5px] text-muted-foreground">{source.needs}</p>
        </div>
      </div>

      <div className="grid gap-4 @container sm:grid-cols-[1fr_auto]">
        <div className="space-y-1.5">
          <Label htmlFor="conn-label" className="text-[13px]">
            Name
          </Label>
          <Input id="conn-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} className="h-9" />
        </div>
        <div className="space-y-1.5">
          <span className="text-[13px] font-medium">Colour</span>
          <div className="flex h-9 items-center gap-1.5" role="radiogroup" aria-label="Colour">
            <button type="button" role="radio" aria-checked={!color} aria-label="No colour" onClick={() => setColor(null)} className={cn("h-5 w-5 rounded-full border border-border bg-background", !color && "ring-2 ring-ring ring-offset-2 ring-offset-background")} />
            {CONNECTION_COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c.replace("chart-", "Colour ")} onClick={() => setColor(c)} className={cn("h-5 w-5 rounded-full", COLOR_CLASS[c].dot, color === c && "ring-2 ring-ring ring-offset-2 ring-offset-background")} />
            ))}
          </div>
        </div>
      </div>

      {needsRunner(source) && (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-[13px] font-medium">Where it runs</legend>
          {runners.length ? (
            <div className="space-y-1.5" role="radiogroup" aria-label="Where it runs">
              {runners.map((r) => (
                <HostOption key={r.id} value={`runner:${r.id}`} host={host} setHost={setHost} title={r.id === thisRunnerId ? "This Mac" : r.name} sub={r.connected ? "Online" : "Offline"} online={r.connected} />
              ))}
              {runners.length > 1 && <HostOption value="runner:*" host={host} setHost={setHost} title="Any of my machines" sub="Whichever is online and signed in" online={runners.some((r) => r.connected)} />}
            </div>
          ) : (
            <div className="rounded-2xl bg-card p-4">
              <RunnerHelp />
            </div>
          )}
          {source.group === "subscription" && <p className="text-[12px] text-muted-foreground">You sign in with the vendor's own login on that machine. shipwith never holds those credentials.</p>}
        </fieldset>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-[13px] text-destructive">
          {error}
        </p>
      )}

      {source.group === "key" ? (
        <div className="space-y-4">
          {source.oneClick && (
            <div className="space-y-2">
              <Button
                className="w-full"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await startOpenRouterConnect((await api.openrouterKey()).authUrl);
                  } catch (e) {
                    toast((e as Error).message, "err");
                    setBusy(false);
                  }
                }}
              >
                Sign in with OpenRouter
              </Button>
              <p className="text-center text-[12px] text-muted-foreground">or paste a key</p>
            </div>
          )}
          <CredentialsForm key={source.driverId} fields={fields} vendor={source.label} checking={busy} onSubmit={(v) => create(v)} submitLabel="Connect" />
        </div>
      ) : (
        <Button onClick={() => create()} disabled={busy}>
          {busy ? "Adding…" : runners.length ? "Continue" : "Continue without a machine"}
        </Button>
      )}
    </div>
  );
}

function HostOption({ value, host, setHost, title, sub, online }: { value: string; host: string; setHost: (h: string) => void; title: string; sub: string; online: boolean }) {
  const on = host === value;
  return (
    <button type="button" role="radio" aria-checked={on} onClick={() => setHost(value)} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ring-1 transition-colors", on ? "bg-accent ring-ring" : "ring-border hover:bg-muted")}>
      <span className={cn("h-2 w-2 shrink-0 rounded-full", online ? "bg-success" : "bg-muted-foreground")} aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{title}</span>
      <span className="text-[12.5px] text-muted-foreground">{sub}</span>
    </button>
  );
}

function CheckStep({ connection: c, onDone }: { connection: ConnectionView; onDone: () => void }) {
  const signedIn = c.status?.auth === "authenticated";
  const [done, setDone] = useState(signedIn);
  useEffect(() => {
    if (signedIn) setDone(true);
  }, [signedIn]);
  return (
    <div className="space-y-5">
      {!done ? (
        <div className="rounded-2xl bg-card p-4">
          <ConnectionAuth connection={c} autoStart onSucceeded={() => setDone(true)} />
        </div>
      ) : (
        <>
          <Summary c={c} />
          <UseItFor c={c} />
        </>
      )}
      <div className="flex gap-2">
        <Button onClick={onDone} variant={done ? "default" : "ghost"}>
          {done ? "Done" : "Finish later"}
        </Button>
      </div>
    </div>
  );
}

function Summary({ c }: { c: ConnectionView }) {
  const s = c.status;
  const parts = [s?.account?.email ? `Signed in as ${redactEmail(s.account.email)}` : c.family === "agent" ? "Signed in" : "Connected", s?.account?.plan, s?.models != null ? `${s.models} models` : null].filter(Boolean);
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-card p-4">
      <ConnectionTile driverId={c.driverId} color={c.color} size={40} />
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-[14.5px] font-medium">
          <Check size={14} weight="bold" className="text-success" /> {c.label}
        </p>
        <p className="text-[13px] text-muted-foreground">{parts.join(" · ")}.</p>
      </div>
    </div>
  );
}

/** Quick toggles that put this connection first in a role (or take it out). */
function UseItFor({ c }: { c: ConnectionView }) {
  const { roles, replace } = useRoles();
  const { models } = useConnectionModels(c.id);
  const [busy, setBusy] = useState<string | null>(null);
  const offered = QUICK_ROLES.filter((r) => c.family && (r.families as readonly string[]).includes(c.family));
  if (!offered.length) return null;
  return (
    <div className="space-y-2">
      <p className="text-[13px] font-medium">Use it for…</p>
      <div className="divide-y divide-border rounded-2xl bg-card">
        {offered.map((q) => {
          const role = roles?.find((r) => r.role === q.role);
          const on = role?.chain[0]?.connectionId === c.id;
          return (
            <label key={q.role} className="flex items-center gap-3 px-4 py-2.5 text-[13.5px]">
              <span className="flex-1">{q.label}</span>
              <Switch
                checked={on}
                disabled={!role || !models || busy === q.role}
                onCheckedChange={async (next) => {
                  if (!role || !models) return;
                  setBusy(q.role);
                  try {
                    replace((await api.setRole(q.role, { chain: chainUsing(role.chain, c.id, modelForRole(q.role, models), next), policy: role.policy })).role);
                  } catch (e) {
                    toast((e as Error).message, "err");
                  } finally {
                    setBusy(null);
                  }
                }}
                aria-label={`Use ${c.label} for ${q.label.toLowerCase()}`}
              />
            </label>
          );
        })}
      </div>
    </div>
  );
}
