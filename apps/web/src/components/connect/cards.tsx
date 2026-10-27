// Connect apps: the cards behind each Marketplace tile (model access, Google, Supabase, chat
// surfaces, the CLI). Code and deploy cards live in coding/ConnectCards.tsx.
import { Check, Copy, RefreshCw, Terminal, Trash2 } from "@/components/icons";
import { useEffect, useState } from "react";
import { PROVIDERS, type ApiProviderId } from "@shipwith/core";
import { IntegrationTile } from "../IntegrationLogo";
import { ProviderTile } from "../ProviderMark";
import { forgetProviderModels } from "../../lib/models";
import { Field } from "../ui";
import { api, type ConnectorInfo, type GoogleStatus, type OpenRouterStatus } from "../../lib/api";
import { startOpenRouterConnect } from "../../lib/openrouter";
import { actions, toast, useStore } from "../../lib/store";

export function CopyField({ value, label }: { value: string; label: string }) {
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <input className="input font-mono text-[11.5px]" readOnly value={value} />
        <button className="btn btn-outline h-10 w-10 p-0" onClick={() => navigator.clipboard.writeText(value).then(() => toast("Copied"))} aria-label={`Copy ${label}`}><Copy size={14} /></button>
      </div>
    </Field>
  );
}

function Links({ info, kind, onChange }: { info: ConnectorInfo; kind: string; onChange: () => void }) {
  const bots = useStore((s) => Object.values(s.bots));
  if (info.links.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <span className="label">{kind === "telegram" ? "Linked chats" : "Channels"}</span>
      {info.links.map((l) => (
        <div key={l.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-card shadow-card-2 px-3 py-2 text-[13px]">
          <span className="min-w-0 flex-1 truncate font-medium">{l.label || l.externalId}</span>
          <select className="input h-8 w-auto text-[12.5px]" value={l.activeBotId ?? ""} onChange={async (e) => { await api.updateLink(l.id, { activeBotId: e.target.value }); onChange(); }}>
            <option value="">Default bot</option>
            {bots.map((b) => <option key={b.id} value={b.id}>{b.emoji} {b.name}</option>)}
          </select>
          <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <input type="checkbox" checked={l.proactive} onChange={async () => { await api.updateLink(l.id, { proactive: !l.proactive }); onChange(); }} /> proactive
          </label>
          <button onClick={async () => { await api.deleteLink(l.id); onChange(); }} aria-label="Unlink"><Trash2 size={13} className="text-muted-foreground hover:text-destructive" /></button>
        </div>
      ))}
    </div>
  );
}

const money = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`;

/** Bring-your-own OpenRouter key: one-click OAuth, or paste a key. */
export function OpenRouterCard() {
  const [s, setS] = useState<OpenRouterStatus | null>(null);
  const [key, setKey] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [busy, setBusy] = useState("");
  const load = async () => {
    setS(await api.openrouterKey());
    actions.setMe(await api.me());
  };
  useEffect(() => {
    api.openrouterKey().then(setS);
  }, []);
  const run = async (k: string, fn: () => Promise<unknown>) => {
    setBusy(k);
    try {
      await fn();
      await load();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy("");
    }
  };
  const own = !!s?.last4;
  const sub = own
    ? `Connected · key …${s.last4}${s.source === "oauth" ? " · via OpenRouter login" : ""}`
    : s?.sharedKey
      ? "Running on this server's shared key. Connect your own to use your OpenRouter credits."
      : "Required. Your bots run on your own OpenRouter key, so you pay model providers directly.";
  return (
    <section className="rounded-xl bg-card shadow-card space-y-4 p-5">
      <div className="flex items-center gap-3">
        <IntegrationTile name="openrouter" size={44} />
        <div className="flex-1">
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">OpenRouter</h2>
          <p className="text-[12.5px] text-muted-foreground">{s ? sub : "Model access for your bots."}</p>
        </div>
        {own && s.valid !== false && <span className="chip text-success"><Check size={12} /> connected</span>}
      </div>
      {own && s.valid === false && <p className="text-[13px] text-destructive">OpenRouter no longer accepts this key. Reconnect to wake your bots.</p>}
      {own && s.usage != null && (
        <p className="text-[13px] text-foreground-2">
          {money(s.usage)} used{s.limit != null ? ` of a ${money(s.limit)} limit` : ""} · manage at{" "}
          <a className="underline" href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">openrouter.ai/keys</a>
        </p>
      )}
      {s && (!own || replacing) && (
        <div className="space-y-3">
          <button className="btn btn-primary h-10 w-full" disabled={busy === "oauth"} onClick={() => { setBusy("oauth"); startOpenRouterConnect(s.authUrl).catch((e) => { toast((e as Error).message, "err"); setBusy(""); }); }}>
            {own ? "Reconnect with OpenRouter" : "Connect OpenRouter"}
          </button>
          <div className="flex gap-2">
            <input className="input font-mono text-[12.5px]" type="password" autoComplete="off" placeholder="or paste a key: sk-or-…" value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn btn-outline h-10" disabled={!key.trim() || busy === "paste"} onClick={() => run("paste", async () => { await api.setOpenrouterKey(key.trim()); setKey(""); setReplacing(false); toast("OpenRouter key saved"); })}>Save</button>
          </div>
          <p className="text-[12px] text-muted-foreground">Keys are encrypted at rest and only used for your bots' model calls.</p>
        </div>
      )}
      {own && !replacing && (
        <div className="flex gap-2">
          <button className="btn btn-ghost h-8 text-[12.5px]" onClick={() => setReplacing(true)}>Use a different key</button>
          <button className="btn btn-ghost h-8 text-[12.5px] text-destructive" onClick={() => run("del", () => api.removeOpenrouterKey())}>Disconnect</button>
        </div>
      )}
    </section>
  );
}

/**
 * A direct model provider's key: Anthropic, OpenAI, xAI, or a LiteLLM proxy (its URL plus a key).
 * The server checks the key against the provider's model list before saving it, encrypted.
 */
export function ProviderKeyCard({ provider }: { provider: Exclude<ApiProviderId, "openrouter"> }) {
  const info = PROVIDERS[provider];
  const status = useStore((s) => s.me?.providers?.[provider]);
  const [key, setKey] = useState("");
  const [url, setUrl] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [busy, setBusy] = useState("");
  const proxy = provider === "litellm";
  const run = async (k: string, fn: () => Promise<unknown>) => {
    setBusy(k);
    try {
      await fn();
      forgetProviderModels(provider);
      actions.setMe(await api.me());
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy("");
    }
  };
  const on = !!status?.connected;
  const sub = on
    ? `Connected · key …${status.last4}${proxy && status.host ? ` · ${status.host}` : ""}`
    : proxy
      ? "Your own LiteLLM proxy: bots use the models it serves, on its keys and budgets."
      : `Bots on ${info.label}'s models call it directly on your key, so you pay ${info.label} directly.`;
  return (
    <section className="space-y-4 rounded-xl bg-card p-5 shadow-card">
      <div className="flex items-center gap-3">
        <ProviderTile provider={provider} size={44} />
        <div className="flex-1">
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">{info.label}</h2>
          <p className="text-[12.5px] text-muted-foreground">{sub}</p>
        </div>
        {on && (
          <span className="chip text-success">
            <Check size={12} /> connected
          </span>
        )}
      </div>
      {(!on || replacing) && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run("save", async () => {
              const r = await api.setProviderKey(provider, key.trim(), proxy ? url.trim() : undefined);
              setKey("");
              setReplacing(false);
              toast(`${info.label} connected · ${r.models} model${r.models === 1 ? "" : "s"} available`);
            });
          }}
        >
          {proxy && <input className="input font-mono text-[12.5px]" inputMode="url" autoComplete="off" placeholder="https://llm.your-company.com" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Proxy URL" />}
          <div className="flex gap-2">
            <input className="input font-mono text-[12.5px]" type="password" autoComplete="off" placeholder={`Paste a key: ${info.keyHint}`} value={key} onChange={(e) => setKey(e.target.value)} aria-label={`${info.label} key`} />
            <button className="btn btn-primary h-10" type="submit" disabled={!key.trim() || (proxy && !url.trim()) || busy === "save"}>
              {busy === "save" ? "Checking…" : "Save"}
            </button>
          </div>
          <p className="text-[12px] text-muted-foreground">
            {proxy ? "The proxy must be reachable on https from the internet. " : (
              <>
                Get a key at{" "}
                <a className="underline" href={info.keyUrl} target="_blank" rel="noreferrer">
                  {new URL(info.keyUrl).host}
                </a>
                .{" "}
              </>
            )}
            Keys are encrypted at rest and only used for your bots' model calls.
          </p>
        </form>
      )}
      {on && !replacing && (
        <div className="flex gap-2">
          <button className="btn btn-ghost h-8 text-[12.5px]" onClick={() => setReplacing(true)}>
            Use a different key
          </button>
          <button className="btn btn-ghost h-8 text-[12.5px] text-destructive" onClick={() => run("del", () => api.removeProviderKey(provider))}>
            Disconnect
          </button>
        </div>
      )}
    </section>
  );
}

export const GOOGLE_RESULT: Record<string, [string, "ok" | "err"]> = {
  connected: ["Google connected", "ok"],
  denied: ["Google access wasn't granted", "err"],
  expired: ["That Google sign-in expired. Try again.", "err"],
  error: ["Couldn't connect Google. Try again.", "err"],
};

/** Gmail (send only), Drive and Docs for the bots, through one Google account. */
export function GoogleCard() {
  const [s, setS] = useState<GoogleStatus | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.google().then(setS);
  }, []);
  if (!s?.available) return null;
  const services = [s.gmail && "Gmail", s.drive && "Drive", s.docs && "Docs"].filter(Boolean).join(" · ");
  return (
    <section className="rounded-xl bg-card shadow-card space-y-4 p-5">
      <div className="flex items-center gap-3">
        <IntegrationTile name="google" size={44} />
        <div className="flex-1">
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Google</h2>
          <p className="text-[12.5px] text-muted-foreground">{s.configured ? `${s.email}${services ? ` · ${services}` : ""}` : "Let your bots send email for you, and read and write Docs."}</p>
        </div>
        {s.configured && <span className="chip text-success"><Check size={12} /> connected</span>}
      </div>
      {s.configured ? (
        <>
          <p className="text-[12.5px] text-muted-foreground">Ask a bot things like "email Alice the meeting notes" or "write this up as a Doc". Sending email always asks you first, and shipwith never reads your inbox.</p>
          <button className="btn btn-ghost h-8 text-[12.5px] text-destructive" onClick={async () => { await api.removeConnector("google"); setS(await api.google()); }}>Disconnect Google</button>
        </>
      ) : (
        <>
          <button className="btn btn-primary h-10 w-full" disabled={busy} onClick={async () => { setBusy(true); try { location.assign((await api.startGoogle()).url); } catch (e) { toast((e as Error).message, "err"); setBusy(false); } }}>
            Connect Google
          </button>
          <p className="text-[12px] text-muted-foreground">shipwith only sees Drive files it creates or you open with it. See the <a className="underline" href="/privacy">privacy policy</a>.</p>
        </>
      )}
    </section>
  );
}

export function SupabaseCard() {
  const s = useStore((st) => st.supabase);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rounded-xl bg-card shadow-card space-y-4 p-5">
      <div className="flex items-center gap-3">
        <IntegrationTile name="supabase" size={44} />
        <div className="flex-1">
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Supabase</h2>
          <p className="text-[12.5px] text-muted-foreground">
            {s?.configured ? `${s.projects?.length ?? 0} project${s.projects?.length === 1 ? "" : "s"}: ${(s.projects ?? []).map((p) => p.name).join(", ")}` : "Let your bots read your databases and run migrations you can watch live."}
          </p>
        </div>
        {s?.configured && (
          <span className="chip text-success">
            <Check size={12} /> connected
          </span>
        )}
      </div>
      {s?.configured ? (
        <>
          <p className="text-[12.5px] text-muted-foreground">Type @Supabase in any chat. Agents dry-run every migration first, and applying one asks Auto Review. Link a database to a project in its Settings so its agents use it by default.</p>
          <div className="flex gap-2">
            <button className="btn btn-outline h-8 text-[12.5px]" disabled={busy} onClick={() => run(async () => actions.setSupabase(await api.refreshSupabase()))}>
              <RefreshCw size={13} /> Refresh projects
            </button>
            <button className="btn btn-ghost h-8 text-[12.5px] text-destructive" disabled={busy} onClick={() => run(async () => { await api.removeConnector("supabase"); actions.setSupabase({ configured: false }); })}>
              Disconnect Supabase
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex gap-2">
            <input className="input font-mono text-[12.5px]" type="password" autoComplete="off" placeholder="sbp_…" value={token} onChange={(e) => setToken(e.target.value)} />
            <button
              className="btn btn-primary h-10 shrink-0"
              disabled={!token.trim() || busy}
              onClick={() =>
                run(async () => {
                  actions.setSupabase(await api.connectSupabase(token.trim()));
                  setToken("");
                  toast("Supabase connected", "ok");
                })
              }
            >
              Connect
            </button>
          </div>
          <p className="text-[12px] text-muted-foreground">
            Create a personal access token at{" "}
            <a className="underline" href="https://supabase.com/dashboard/account/tokens" target="_blank" rel="noreferrer">
              supabase.com/dashboard/account/tokens
            </a>{" "}
            and paste it here. It's stored encrypted and never shown again.
          </p>
        </>
      )}
    </section>
  );
}


/** Telegram and Slack share one status load. */
function useConnectors() {
  const [info, setInfo] = useState<{ telegram: ConnectorInfo; slack: ConnectorInfo } | null>(null);
  const [busy, setBusy] = useState("");
  const load = () => api.connectors().then(setInfo);
  useEffect(() => {
    load();
  }, []);
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
      await load();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy("");
    }
  };
  return { info, busy, run, load };
}

export function TelegramCard() {
  const { info, busy, run, load } = useConnectors();
  const [tgToken, setTgToken] = useState("");
  const [tgLink, setTgLink] = useState("");
  return (
          <section className="rounded-xl bg-card shadow-card space-y-4 p-5">
            <div className="flex items-center gap-3">
              <IntegrationTile name="telegram" size={44} />
              <div className="flex-1">
                <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Telegram</h2>
                <p className="text-[12.5px] text-muted-foreground">{info?.telegram.configured ? `Connected as @${info.telegram.username}` : "Chat with any bot from Telegram. Approvals arrive as buttons."}</p>
              </div>
              {info?.telegram.configured && <span className="chip text-success"><Check size={12} /> connected</span>}
            </div>
            {!info?.telegram.configured ? (
              <>
                <ol className="list-decimal space-y-1 pl-5 text-[13px] text-foreground-2">
                  <li>Message <span className="font-mono">@BotFather</span> on Telegram and send <span className="font-mono">/newbot</span>.</li>
                  <li>Paste the token it gives you below.</li>
                  <li>Open the link shipwith gives you to link your chat.</li>
                </ol>
                <div className="flex gap-2">
                  <input className="input font-mono text-[12.5px]" placeholder="123456789:AA…" value={tgToken} onChange={(e) => setTgToken(e.target.value)} />
                  <button className="btn btn-primary h-10" disabled={!tgToken || busy === "tg"} onClick={() => run("tg", async () => { const r = await api.setupTelegram(tgToken.trim()); setTgLink(r.linkUrl); setTgToken(""); })}>Connect</button>
                </div>
              </>
            ) : (
              <>
                {tgLink ? (
                  <a className="btn btn-accent w-full" href={tgLink} target="_blank" rel="noreferrer">Open Telegram to link this chat →</a>
                ) : (
                  <button className="btn btn-outline w-full" onClick={() => run("tglink", async () => setTgLink((await api.telegramLink()).linkUrl))}>Link another chat</button>
                )}
                <Links info={info.telegram} kind="telegram" onChange={load} />
                <p className="text-[12px] text-muted-foreground">In Telegram: just type to talk · <span className="font-mono">/bots</span> · <span className="font-mono">/use &lt;handle&gt;</span> · <span className="font-mono">/routines</span></p>
                <button className="btn btn-ghost h-8 text-[12.5px] text-destructive" onClick={() => run("tgdel", async () => { await api.removeConnector("telegram"); setTgLink(""); })}>Disconnect Telegram</button>
              </>
            )}
          </section>
  );
}

export function SlackCard() {
  const { info, busy, run, load } = useConnectors();
  const [slack, setSlack] = useState({ botToken: "", signingSecret: "" });
  return (
          <section className="rounded-xl bg-card shadow-card space-y-4 p-5">
            <div className="flex items-center gap-3">
              <IntegrationTile name="slack" size={44} />
              <div className="flex-1">
                <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Slack</h2>
                <p className="text-[12.5px] text-muted-foreground">{info?.slack.configured ? `Connected to ${info.slack.team}` : "Team bots in your workspace. Mention them in a channel or DM them."}</p>
              </div>
              {info?.slack.configured && <span className="chip text-success"><Check size={12} /> connected</span>}
            </div>
            {info && (
              <div className="space-y-3">
                <ol className="list-decimal space-y-1 pl-5 text-[13px] text-foreground-2">
                  <li>Create a Slack app (api.slack.com/apps) with bot scopes <span className="font-mono">app_mentions:read chat:write im:history im:read</span>.</li>
                  <li>Enable Event Subscriptions with the Request URL below; subscribe to <span className="font-mono">app_mention</span> and <span className="font-mono">message.im</span>.</li>
                  <li>Enable Interactivity with the second URL (for approval buttons), then install the app.</li>
                </ol>
                <CopyField label="Events request URL" value={info.slack.webhookUrl} />
                <CopyField label="Interactivity URL" value={info.slack.interactivityUrl ?? ""} />
              </div>
            )}
            {!info?.slack.configured ? (
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input className="input font-mono text-[12.5px]" placeholder="xoxb-…" value={slack.botToken} onChange={(e) => setSlack({ ...slack, botToken: e.target.value })} />
                <input className="input font-mono text-[12.5px]" placeholder="Signing secret" value={slack.signingSecret} onChange={(e) => setSlack({ ...slack, signingSecret: e.target.value })} />
                <button className="btn btn-primary h-10" disabled={!slack.botToken || !slack.signingSecret || busy === "slack"} onClick={() => run("slack", async () => { await api.setupSlack(slack.botToken.trim(), slack.signingSecret.trim()); setSlack({ botToken: "", signingSecret: "" }); })}>Connect</button>
              </div>
            ) : (
              <>
                <Links info={info.slack} kind="slack" onChange={load} />
                <p className="text-[12px] text-muted-foreground">In a channel: <span className="font-mono">@shipwith use &lt;handle&gt;</span> binds a bot to that channel.</p>
                <button className="btn btn-ghost h-8 text-[12.5px] text-destructive" onClick={() => run("sldel", () => api.removeConnector("slack") as Promise<any>)}>Disconnect Slack</button>
              </>
            )}
          </section>
  );
}

export function TerminalCard() {
  return (
          <section className="rounded-xl bg-card shadow-card space-y-3 p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Terminal size={20} /></span>
              <div>
                <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Terminal</h2>
                <p className="text-[12.5px] text-muted-foreground">The shipwith CLI: an interactive TUI plus scriptable commands.</p>
              </div>
            </div>
            <pre className="rounded-xl bg-muted p-3 font-mono text-[12.5px]">{`npm i -g shipwith\nshipwith login${location.origin === "https://app.shipwith.si" ? "" : ` --server ${location.origin}`}\nshipwith         # interactive\nshipwith send primary "what's on today?"`}</pre>
          </section>
  );
}
