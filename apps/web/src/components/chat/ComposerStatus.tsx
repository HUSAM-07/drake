// The strip on the composer's top edge: the project's git branch and folder, and a ring showing how
// full the agent's context window is. The ring opens the Agent Limits Card. The branch comes from the
// project's connected GitHub repo, so opening a chat never wakes the computer.
import type { BotSummary, ContextKind, ContextMapData, Project, ProjectRepo, ProviderId } from "@shipwith/core";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Folder, GitBranch } from "@/components/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api, type OpenRouterStatus } from "../../lib/api";
import { providerLabel } from "../../lib/models";
import { useStore } from "../../lib/store";
import { AgentLimitsCard, formatTokens, type ContextSegment, type UsageLimit } from "./AgentLimitsCard";

/** Buckets in the order the model reads them; colours match the Context Map. */
const BUCKETS: { kind: ContextKind; label: string }[] = [
  { kind: "system", label: "System prompt" },
  { kind: "tools", label: "Tool definitions" },
  { kind: "memory", label: "Memory" },
  { kind: "file", label: "Files" },
  { kind: "web", label: "Web pages" },
  { kind: "result", label: "Tool results" },
  { kind: "image", label: "Images" },
  { kind: "chat", label: "Chat" },
];

const repos = new Map<string, Promise<ProjectRepo | null>>();
const repoOf = (projectId: string) => {
  if (!repos.has(projectId)) repos.set(projectId, api.projectCoding(projectId).then((r) => r.coding.repo, () => null));
  return repos.get(projectId)!;
};

const money = (n: number) => (n < 1 ? `$${n.toFixed(2)}` : n < 100 ? `$${n.toFixed(2).replace(/\.00$/, "")}` : `$${Math.round(n)}`);

/** "in 2 hr 46 min" within a day, otherwise "Tue 3:00 PM". */
function resetsAt(iso: string): string {
  const at = new Date(iso);
  const ms = at.getTime() - Date.now();
  if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return "Resets now";
  if (ms < 86_400_000) {
    const h = Math.floor(ms / 3_600_000);
    const m = Math.round((ms % 3_600_000) / 60_000);
    return `Resets in ${h ? `${h} hr ` : ""}${m} min`;
  }
  return `Resets ${at.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}`;
}

const INTERVAL: Record<string, string> = { daily: "Daily budget", weekly: "Weekly budget", monthly: "Monthly budget" };

/** OpenRouter's caps on the key as limit rows, and its spend as stats. */
function keyLimits(key: OpenRouterStatus | null): { limits: UsageLimit[]; stats: { label: string; value: string }[] } {
  const spend = key?.spend;
  if (!spend) return { limits: [], stats: [] };
  const limits: UsageLimit[] = spend.budgets.map((b) => ({
    label: b.resetInterval ? (INTERVAL[b.resetInterval] ?? "Budget") : "Key limit",
    used: b.limit > 0 ? b.spend / b.limit : null,
    detail: b.resetsAt ? resetsAt(b.resetsAt) : "Doesn't reset",
    value: `${money(b.spend)} of ${money(b.limit)}`,
  }));
  if (limits.length === 0 && key?.limit) {
    const spent = spend.limitRemaining != null ? key.limit - spend.limitRemaining : (key.usage ?? 0);
    limits.push({ label: "Key limit", used: spent / key.limit, detail: spend.limitReset ? `Resets ${spend.limitReset}` : "Doesn't reset", value: `${money(spent)} of ${money(key.limit)}` });
  }
  if (spend.freeRequests) limits.push({ label: "Free model requests today", used: spend.freeRequests.used / spend.freeRequests.limit, detail: "Resets at midnight UTC", value: `${spend.freeRequests.used} of ${spend.freeRequests.limit}` });
  const stats = [
    { label: "Today", value: spend.daily },
    { label: "This week", value: spend.weekly },
    { label: "This month", value: spend.monthly },
  ].flatMap((s) => (s.value == null ? [] : [{ label: s.label, value: money(s.value) }]));
  return { limits, stats };
}

/** What the limits section says when it has no rows. */
function limitsNote(provider: ProviderId, key: OpenRouterStatus | null): string {
  if (provider !== "openrouter") return `${providerLabel(provider)} doesn't report usage to shipwith. Check its own dashboard.`;
  if (!key) return "Loading…";
  if (key.spend) return "No spending caps on this key.";
  if (!key.connected) return "Connect an OpenRouter key to see what it has spent.";
  return key.sharedKey ? "Running on the server's key." : "OpenRouter didn't report usage for this key.";
}

/** The context window as buckets, from the Context Map's items. */
function segments(data: ContextMapData): ContextSegment[] {
  return BUCKETS.flatMap(({ kind, label }) => {
    const items = data.items.filter((i) => i.kind === kind);
    const tokens = items.reduce((n, i) => n + i.tokens, 0);
    if (!tokens) return [];
    return [{ id: kind, label, tokens, tone: `cm-${kind} bg-kind`, items: items.map((i) => ({ label: i.name, tokens: i.tokens })) }];
  });
}

export function ComposerStatus({ bot, project, busy }: { bot: BotSummary; project?: Project; busy: boolean }) {
  const [context, setContext] = useState<ContextMapData | null>(null);
  const [repo, setRepo] = useState<ProjectRepo | null>(null);
  const [key, setKey] = useState<OpenRouterStatus | null>(null);
  const plan = useStore((s) => s.me?.plan);
  const provider = bot.provider ?? "openrouter";

  // Refresh when a run ends (it changed what the next call carries).
  useEffect(() => {
    if (busy) return;
    let live = true;
    api.context(bot.id).then((d) => live && setContext(d), () => {});
    return () => {
      live = false;
    };
  }, [bot.id, busy]);
  useEffect(() => {
    setRepo(null);
    if (project) void repoOf(project.id).then(setRepo);
  }, [project?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const share = context && context.window ? context.used / context.window : 0;
  const { limits, stats } = keyLimits(key);
  return (
    <div className="relative z-0 mx-5 -mb-4 flex items-center gap-3 rounded-t-2xl bg-muted px-3.5 pt-1.5 pb-5 text-[12px] text-muted-foreground">
      {repo && (
        <a href={`${repo.htmlUrl}/tree/${encodeURIComponent(repo.defaultBranch)}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 hover:text-foreground" title={`${repo.fullName} · ${repo.defaultBranch}`}>
          <GitBranch size={13} />
          <span className="truncate font-mono">{repo.defaultBranch}</span>
        </a>
      )}
      {project && (
        <Link to={`/app/project/${project.id}`} className="flex min-w-0 items-center gap-1 hover:text-foreground">
          <Folder size={13} />
          <span className="truncate">{project.name}</span>
        </Link>
      )}
      <Popover onOpenChange={(open) => open && provider === "openrouter" && api.openrouterKey().then(setKey, () => {})}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={!context}
            className="ml-auto flex shrink-0 items-center gap-1.5 rounded-full px-1.5 py-0.5 tabular-nums transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
            aria-label={context ? `Context window ${Math.round(share * 100)}% full. Show usage and limits` : "Context window"}
          >
            <Ring share={share} />
            {context ? `${Math.round(share * 100)}%` : "–"}
          </button>
        </PopoverTrigger>
        <PopoverContent side="top" align="end" sideOffset={10} className="w-[min(360px,calc(100vw-24px))] rounded-2xl p-0">
          {context && (
            <AgentLimitsCard
              context={{ max: context.window, segments: segments(context), marker: { at: context.compactAt, label: `Older messages get summarised at ${formatTokens(context.compactAt)} tokens.` } }}
              plan={plan}
              planHref="/app/settings"
              limits={limits}
              stats={stats}
              limitsNote={limitsNote(provider, key)}
            />
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** A 16px ring, filled clockwise by `share`. */
function Ring({ share }: { share: number }) {
  const tone = share >= 0.9 ? "text-destructive" : share >= 0.7 ? "text-warning" : "text-foreground";
  return (
    <svg viewBox="0 0 16 16" className={`size-4 -rotate-90 ${tone}`} aria-hidden>
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="2.2" />
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" pathLength={100} strokeDasharray={`${Math.max(share > 0 ? 2 : 0, Math.min(100, share * 100))} 100`} />
    </svg>
  );
}
