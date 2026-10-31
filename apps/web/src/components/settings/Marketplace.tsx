// Marketplace: find a teammate (agent templates) or a tool to connect. Each tool opens its
// existing connect card in a detail view; connection status comes from the same APIs. Model
// providers live in Settings → Models: their tiles here are links into it.
import { motion } from "motion/react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Check, ChevronRight, Search, Terminal, X } from "@/components/icons";
import { IntegrationTile } from "../IntegrationLogo";
import { cn } from "@/lib/utils";
import { CharacterAvatar } from "../avatar/CharacterAvatar";
import { CodeAndDeployCards, type CodeCard } from "../coding/ConnectCards";
import { ProviderTile } from "../ProviderMark";
import { GOOGLE_RESULT, GoogleCard, SlackCard, SupabaseCard, TelegramCard, TerminalCard } from "../connect/cards";
import { api } from "../../lib/api";
import { useAppConnections, useConnections, type AppId } from "../../lib/connections";
import { actions, toast, useStore } from "../../lib/store";
import { TEAMMATES, type Teammate } from "../../lib/teammates";

type Tab = "discover" | "apps" | "teammates" | "connected";
const TABS: { id: Tab; label: string }[] = [
  { id: "discover", label: "Discover" },
  { id: "apps", label: "Apps" },
  { id: "teammates", label: "Teammates" },
  { id: "connected", label: "Connected" },
];

export type { AppId };

interface AppDef {
  id: AppId;
  name: string;
  category: string;
  blurb: string;
  mark: ReactNode;
  card?: ReactNode;
  /** A model provider: the driver id its tile opens in Settings → Models. */
  models?: string;
}

const tile = (children: ReactNode, ink = false) => (
  <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-border", ink ? "bg-primary text-primary-foreground" : "bg-background text-foreground")}>{children}</span>
);

const code = (only: CodeCard) => <CodeAndDeployCards only={only} />;

export const APPS: AppDef[] = [
  { id: "openrouter", name: "OpenRouter", category: "Models", blurb: "Model access for every agent, on your own key and credits.", mark: <IntegrationTile name="openrouter" />, models: "openrouter" },
  { id: "anthropic", name: "Anthropic", category: "Models", blurb: "Claude models directly, on your Anthropic API key.", mark: <ProviderTile provider="anthropic" />, models: "anthropic" },
  { id: "openai", name: "OpenAI", category: "Models", blurb: "GPT models directly, on your OpenAI API key.", mark: <ProviderTile provider="openai" />, models: "openai-compatible:openai" },
  { id: "xai", name: "xAI", category: "Models", blurb: "Grok models directly, on your xAI API key.", mark: <ProviderTile provider="xai" />, models: "openai-compatible:xai" },
  { id: "litellm", name: "LiteLLM", category: "Models", blurb: "Your own LiteLLM proxy: its models, keys and budgets.", mark: <ProviderTile provider="litellm" />, models: "openai-compatible:litellm" },
  { id: "google", name: "Google", category: "Email and docs", blurb: "Send Gmail with your approval, and read and write Drive and Docs.", mark: <IntegrationTile name="google" />, card: <GoogleCard /> },
  { id: "supabase", name: "Supabase", category: "Database", blurb: "Query your databases and run migrations you can watch live.", mark: <IntegrationTile name="supabase" />, card: <SupabaseCard /> },
  { id: "github", name: "GitHub", category: "Code", blurb: "Pick the repositories coding agents work on. They open PRs; you merge.", mark: <IntegrationTile name="github" />, card: code("github") },
  { id: "agents", name: "Coding agents", category: "Code", blurb: "Claude Code or Codex on your machine, or in your cloud computer.", mark: <IntegrationTile name="claude" />, card: code("agents") },
  { id: "cloudflare", name: "Cloudflare", category: "Deploys", blurb: "Deploy merged work to your own Cloudflare account.", mark: <IntegrationTile name="cloudflare" />, card: code("cloudflare") },
  { id: "vercel", name: "Vercel", category: "Deploys", blurb: "Preview every PR and deploy the merge with Vercel's Git integration.", mark: <IntegrationTile name="vercel" />, card: code("vercel") },
  { id: "telegram", name: "Telegram", category: "Chat", blurb: "Talk to any agent from Telegram. Approvals arrive as buttons.", mark: <IntegrationTile name="telegram" />, card: <TelegramCard /> },
  { id: "slack", name: "Slack", category: "Chat", blurb: "Team agents in your workspace: mention them or DM them.", mark: <IntegrationTile name="slack" />, card: <SlackCard /> },
  { id: "terminal", name: "Terminal", category: "Developer", blurb: "The shipwith CLI: an interactive TUI plus scriptable commands.", mark: tile(<Terminal size={18} />, true), card: <TerminalCard /> },
];

export function Marketplace({ app, onApp }: { app: AppId | null; onApp: (id: AppId | null) => void }) {
  const [tab, setTab] = useState<Tab>("discover");
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const connections = useAppConnections();
  const models = useConnections().connections ?? [];
  const connected = Object.fromEntries(Object.entries(connections).map(([k, v]) => [k, v !== "off"])) as Partial<Record<AppId, boolean>>;
  for (const a of APPS) if (a.models) connected[a.id] = models.some((c) => c.driverId === a.models);
  /** A model tile opens its connection in Settings → Models, or the add wizard on that provider. */
  const modelsPath = (driverId: string) => {
    const c = models.find((x) => x.driverId === driverId);
    return c ? `/app/settings/models/${c.id}` : `/app/settings/models/new?source=${encodeURIComponent(driverId)}`;
  };
  const open = (a: AppDef) => (a.models ? navigate(modelsPath(a.models), { replace: true, state: history.state?.usr }) : onApp(a.id));

  // Back from an OAuth flow (Google, GitHub): say how it went, then tidy the URL.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const google = GOOGLE_RESULT[params.get("google") ?? ""];
    if (google) toast(...google);
    const gh = params.get("github");
    if (gh === "connected") toast("GitHub connected", "ok");
    if (gh === "error") toast("Couldn't connect GitHub. Try again.", "err");
    if (gh === "unverified") toast("GitHub didn't confirm that installation is yours. Install it again from here.", "err");
    if (gh === "taken") toast("That GitHub installation is connected to another shipwith account.", "err");
    if (google || gh) history.replaceState(history.state, "", location.pathname);
  }, []);

  const query = q.trim().toLowerCase();
  const apps = useMemo(() => APPS.filter((a) => !query || `${a.name} ${a.category} ${a.blurb}`.toLowerCase().includes(query)), [query]);
  const mates = useMemo(() => TEAMMATES.filter((t) => !query || `${t.name} ${t.label} ${t.role}`.toLowerCase().includes(query)), [query]);

  const detail = app ? APPS.find((a) => a.id === app) : null;
  // An old link to a model provider's card: its home is Settings → Models now.
  if (detail?.models) return <Navigate to={modelsPath(detail.models)} replace state={history.state?.usr} />;
  if (detail) {
    return (
      <motion.div key={detail.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2 }} className="space-y-4">
        <p className="text-[14px] text-muted-foreground">{detail.blurb}</p>
        {detail.card}
      </motion.div>
    );
  }

  const showMates = tab === "discover" || tab === "teammates";
  const shownApps = tab === "connected" ? apps.filter((a) => connected[a.id]) : tab === "teammates" ? [] : apps;
  return (
    <div className="space-y-5">
      <label className="flex h-10 items-center gap-2.5 rounded-xl bg-muted px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
        <Search size={16} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an app or teammate" className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-foreground outline-none placeholder:text-muted-foreground" />
        {q && (
          <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="rounded-full p-1 hover:bg-secondary">
            <X size={13} />
          </button>
        )}
      </label>

      <div role="tablist" aria-label="Marketplace" className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn("h-8 shrink-0 rounded-lg px-3 text-[13.5px] font-medium transition-colors", tab === t.id ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {t.label}
          </button>
        ))}
      </div>

      {showMates && mates.length > 0 && (
        <section className="space-y-3">
          <SectionHead title="Meet your next teammate" more={tab === "discover" && mates.length > 4 ? () => setTab("teammates") : undefined} />
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {(tab === "discover" ? mates.slice(0, 4) : mates).map((t) => (
              <TeammateCard key={t.name} t={t} />
            ))}
          </div>
        </section>
      )}

      {shownApps.length > 0 && (
        <section className="space-y-3">
          <SectionHead title={tab === "connected" ? "Connected" : "Tools for your workflow"} more={tab === "discover" && shownApps.length > 6 ? () => setTab("apps") : undefined} />
          <div className="grid gap-2.5 sm:grid-cols-2">
            {(tab === "discover" ? shownApps.slice(0, 6) : shownApps).map((a) => (
              <AppCard key={a.id} a={a} connected={!!connected[a.id]} onOpen={() => open(a)} />
            ))}
          </div>
        </section>
      )}

      {((tab === "connected" && shownApps.length === 0) || (query && !apps.length && !mates.length)) && (
        <div className="rounded-2xl bg-card px-6 py-10 text-center">
          <p className="text-[15px] font-medium">{query ? `Nothing matches "${q}"` : "Nothing connected yet"}</p>
          <p className="mt-1 text-[13px] text-muted-foreground">{query ? "Try a service name, like Gmail or GitHub." : "Start in Settings → Models, so your agents can think."}</p>
        </div>
      )}
    </div>
  );
}

function SectionHead({ title, more }: { title: string; more?: () => void }) {
  return (
    <div className="flex items-center justify-between px-1">
      <h3 className="text-[14px] font-medium">{title}</h3>
      {more && (
        <button type="button" onClick={more} className="flex items-center gap-0.5 text-[13px] text-muted-foreground hover:text-foreground">
          View all <ChevronRight size={13} />
        </button>
      )}
    </div>
  );
}

function AppCard({ a, connected, onOpen }: { a: AppDef; connected: boolean; onOpen: () => void }) {
  return (
    <div className="group flex flex-col rounded-2xl bg-card p-4 transition-colors hover:bg-muted">
      <button type="button" onClick={onOpen} className="flex flex-1 flex-col text-left outline-none">
        <span className="flex items-center gap-3">
          {a.mark}
          <span className="min-w-0">
            <span className="block truncate text-[14.5px] font-medium">{a.name}</span>
            <span className="block truncate text-[12.5px] text-muted-foreground">{a.category}</span>
          </span>
        </span>
        <span className="mt-3 line-clamp-2 text-[13px] leading-snug text-foreground-2">{a.blurb}</span>
      </button>
      <button type="button" onClick={onOpen} className={cn("btn mt-4 h-8 w-full text-[13px]", connected ? "btn-secondary" : "btn-outline bg-background")}>
        {connected ? (
          <>
            <Check size={13} weight="bold" className="text-success" /> Connected
          </>
        ) : (
          "Add"
        )}
      </button>
    </div>
  );
}

function TeammateCard({ t }: { t: Teammate }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const hire = async () => {
    setBusy(true);
    try {
      const bot = await api.createBot({ name: t.name, role: t.role, label: t.label, color: t.color, avatar: { shape: t.shape, face: t.face } });
      actions.upsertBot(bot);
      toast(`${bot.name} joined your team`, "ok");
      navigate(`/app/bot/${bot.id}`, { state: { edit: true } });
    } catch (e) {
      toast((e as Error).message, "err");
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={hire}
      disabled={busy}
      title={t.role}
      className="group flex flex-col items-center gap-2 rounded-2xl bg-card px-3 pt-5 pb-4 text-center transition-colors hover:bg-muted disabled:opacity-60"
    >
      <span className="transition-transform duration-300 ease-out group-hover:-translate-y-0.5 group-hover:scale-105">
        <CharacterAvatar shape={t.shape} face={t.face} color={t.color} size={52} />
      </span>
      <span className="text-[14px] font-medium">{busy ? "Adding…" : t.name}</span>
      <span className="-mt-1.5 text-[12.5px] text-muted-foreground">{t.label}</span>
    </button>
  );
}
