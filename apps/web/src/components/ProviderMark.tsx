// A model provider's mark: the brand's own logo, or a plain icon for what's the user's own: their
// LiteLLM proxy (a route) and their Claude plan, which runs in their own Claude Code (a terminal).
import type { ProviderId } from "@shipwith/core";
import { Route, Terminal } from "@/components/icons";
import { IntegrationLogo, type Integration } from "./IntegrationLogo";
import { cn } from "@/lib/utils";

const MARK: Record<Exclude<ProviderId, "litellm" | "claude-code">, Integration> = { openrouter: "openrouter", anthropic: "anthropic", openai: "openai", xai: "xai" };

export function ProviderMark({ provider, size = 15 }: { provider: ProviderId; size?: number }) {
  if (provider === "litellm") return <Route size={size} />;
  if (provider === "claude-code") return <Terminal size={size} />;
  return <IntegrationLogo name={MARK[provider]} size={size} />;
}

/** The mark on a tile, as Marketplace cards show it. */
export function ProviderTile({ provider, size = 40, className }: { provider: ProviderId; size?: number; className?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-xl bg-background text-foreground ring-1 ring-border", className)} style={{ width: size, height: size }}>
      <ProviderMark provider={provider} size={Math.round(size * 0.5)} />
    </span>
  );
}
