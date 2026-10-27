// Which apps the account has connected, and which need attention (a key that stopped working).
// Read by the Marketplace and by the chat's side panel.
import { useEffect, useState } from "react";
import { api } from "./api";
import { useStore } from "./store";

export type AppId = "openrouter" | "anthropic" | "openai" | "xai" | "litellm" | "google" | "supabase" | "github" | "agents" | "cloudflare" | "vercel" | "telegram" | "slack" | "terminal";
export type Connection = "on" | "off" | "attention";

/** Loaded once per mount; each source fills in as it answers. */
export function useConnections(): Partial<Record<AppId, Connection>> {
  const supabase = useStore((s) => s.supabase?.configured);
  const providers = useStore((s) => s.me?.providers);
  const [state, setState] = useState<Partial<Record<AppId, Connection>>>({});
  useEffect(() => {
    let live = true;
    const merge = (p: Partial<Record<AppId, Connection>>) => live && setState((s) => ({ ...s, ...p }));
    const on = (v: boolean | undefined): Connection => (v ? "on" : "off");
    api.openrouterKey().then((s) => merge({ openrouter: !s.last4 ? "off" : s.valid === false ? "attention" : "on" }), () => {});
    api.google().then((s) => merge({ google: on(s.configured) }), () => {});
    api.connectors().then((c) => merge({ telegram: on(c.telegram.configured), slack: on(c.slack.configured) }), () => {});
    api
      .codingSetup()
      .then((c) => merge({ github: on(c.github.installations.length > 0), agents: on(c.runners.length > 0 || !!c.cloudClaude?.signedIn), cloudflare: on(c.cloudflare.connected), vercel: on(c.vercel.connected) }), () => {});
    return () => {
      live = false;
    };
  }, []);
  const direct = (p: "anthropic" | "openai" | "xai" | "litellm"): Connection => (providers?.[p]?.connected ? "on" : "off");
  return { ...state, supabase: supabase ? "on" : "off", anthropic: direct("anthropic"), openai: direct("openai"), xai: direct("xai"), litellm: direct("litellm") };
}
