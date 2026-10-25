// Supabase as an app's backend: its URL and anon (public) key become the app's environment
// variables on every deploy target, under the names common frameworks read.
import type { Backend } from "../deploy";

export function supabaseBackend(cfg: { token: string; apiBase?: string; fetch?: typeof fetch }): Backend {
  const api = (cfg.apiBase ?? "https://api.supabase.com").replace(/\/$/, "");
  const f = cfg.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  return {
    kind: "supabase",
    async envFor(ref) {
      const res = await f(`${api}/v1/projects/${ref}/api-keys`, { headers: { authorization: `Bearer ${cfg.token}` } });
      if (!res.ok) throw new Error(`Supabase: couldn't read the project's API keys (${res.status})`);
      const keys = (await res.json()) as { name: string; api_key: string }[];
      const anon = keys.find((k) => k.name === "anon")?.api_key ?? keys.find((k) => k.name === "publishable")?.api_key;
      if (!anon) throw new Error("Supabase: the project has no anon key");
      const url = `https://${ref}.supabase.co`;
      return { SUPABASE_URL: url, SUPABASE_ANON_KEY: anon, VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anon, NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anon };
    },
  };
}
