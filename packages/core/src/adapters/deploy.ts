// DeployTarget: where a project's app goes after its PR (a preview) and after the merge
// (production). Adapters: shipwith-cloudflare (paid plans, we host it on Workers for Platforms),
// cloudflare (the user's own account, we only connect it), vercel (Vercel's Git integration builds,
// we read the URLs). Backends (Supabase…) contribute environment variables.
import type { ProcessHost } from "./process";

export type DeployKind = "shipwith-cloudflare" | "cloudflare" | "vercel";

export const DEPLOY_LABELS: Record<DeployKind, string> = {
  "shipwith-cloudflare": "shipwith (Cloudflare)",
  cloudflare: "Your Cloudflare",
  vercel: "Vercel",
};

export interface DeployApp {
  /** Stable, DNS-safe (a-z, 0-9, -), ≤ 40 chars. */
  slug: string;
  /** owner/name */
  repo: string;
}

/** A built app, ready to upload: static assets, or a bundled Worker (plus optional assets). */
export interface BuildArtifact {
  kind: "assets" | "worker";
  files: { path: string; base64: string }[];
  /** worker: the entry module's path among files. */
  main?: string;
  compatibilityDate: string;
}

export interface DeployContext {
  app: DeployApp;
  branch: string;
  sha: string;
  prNumber: number | null;
  /** Backend variables (SUPABASE_URL…) to give the app. */
  vars?: Record<string, string>;
  /** For targets that build where the code is (the user's own Cloudflare). */
  host?: ProcessHost;
  workdir?: string;
  /** For targets that upload a build (shipwith-cloudflare). */
  artifact?: BuildArtifact | null;
  /** promote: the PR's preview URL, so a target can clean up a preview it created. */
  previewUrl?: string | null;
}

export interface DeployResult {
  status: "ready" | "building" | "failed";
  url: string | null;
  detail?: string;
}

export interface DeployTarget {
  kind: DeployKind;
  /** Where its steps run: "server" (API calls only) or "host" (next to the checked-out code). */
  runsOn: "server" | "host";
  /** Needs a BuildArtifact made on the host first. */
  needsArtifact: boolean;
  preview(ctx: DeployContext): Promise<DeployResult>;
  promote(ctx: DeployContext): Promise<DeployResult>;
  teardownPreview?(ctx: DeployContext): Promise<void>;
}

export interface Backend {
  kind: "supabase";
  envFor(ref: string): Promise<Record<string, string>>;
}

/** Preview and production hostnames for a managed app. */
export const appHost = (slug: string, prNumber: number | null, domain: string) => `${prNumber ? `${slug}-pr-${prNumber}` : slug}.${domain}`;
/** The Workers for Platforms script that serves a hostname label ("todo-pr-3" → "a-todo-pr-3"). */
export const scriptName = (label: string) => `a-${label}`;
/** The label for a request host under the apps domain, or null. */
export function appLabel(host: string, domain: string): string | null {
  const h = host.toLowerCase().split(":")[0];
  if (!h.endsWith(`.${domain}`)) return null;
  const label = h.slice(0, -domain.length - 1);
  return /^[a-z0-9](?:[a-z0-9-]{0,60}[a-z0-9])?$/.test(label) ? label : null;
}

/** A DNS-safe app slug from a repo name. */
export const appSlug = (repo: string) =>
  repo
    .split("/")
    .pop()!
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "app";
