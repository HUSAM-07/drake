// Managed deploys (paid plans): each app is a user Worker in our Workers for Platforms dispatch
// namespace, isolated from our own Worker and bindings. Production is script `a-<slug>` at
// <slug>.<appsDomain>; a PR's preview is `a-<slug>-pr-<n>` at <slug>-pr-<n>.<appsDomain>. Our
// Worker's dispatcher maps the hostname to the script (see appLabel / scriptName).
//
// Static sites go up through the assets upload session and get a one-line Worker that serves them.
import { appHost, scriptName, type BuildArtifact, type DeployContext, type DeployResult, type DeployTarget } from "../deploy";

export interface ShipwithCloudflareConfig {
  accountId: string;
  apiToken: string;
  namespace: string;
  /** apps.shipwith.si */
  appsDomain: string;
  apiBase?: string;
  fetch?: typeof fetch;
}

const ASSET_WORKER = `export default { fetch(request, env) { return env.ASSETS.fetch(request); } };\n`;

const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

async function assetHash(base64: string, path: string): Promise<string> {
  const ext = path.includes(".") ? path.split(".").pop()! : "";
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(base64 + ext)));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

const MIME: Record<string, string> = {
  html: "text/html",
  css: "text/css",
  js: "application/javascript",
  mjs: "application/javascript",
  json: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  ico: "image/x-icon",
  txt: "text/plain",
  woff2: "font/woff2",
  wasm: "application/wasm",
};
const mimeOf = (path: string) => MIME[path.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";

export function shipwithCloudflare(cfg: ShipwithCloudflareConfig): DeployTarget {
  const api = (cfg.apiBase ?? "https://api.cloudflare.com/client/v4").replace(/\/$/, "");
  const f = cfg.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const ns = `${api}/accounts/${cfg.accountId}/workers/dispatch/namespaces/${cfg.namespace}/scripts`;

  async function call<T>(url: string, init: RequestInit, token = cfg.apiToken): Promise<T> {
    const res = await f(url, { signal: AbortSignal.timeout(30_000), ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
    const body = (await res.json().catch(() => ({}))) as { success?: boolean; result?: T; errors?: { message: string }[] };
    if (!res.ok || body.success === false) throw new Error(`Cloudflare: ${body.errors?.map((e) => e.message).join("; ") || `${res.status} ${url.replace(api, "")}`}`);
    return body.result as T;
  }

  /** Uploads the static files, returning the completion token the script upload needs. */
  async function uploadAssets(script: string, files: BuildArtifact["files"]): Promise<string> {
    const manifest: Record<string, { hash: string; size: number }> = {};
    const byHash = new Map<string, BuildArtifact["files"][number]>();
    for (const file of files) {
      const hash = await assetHash(file.base64, file.path);
      manifest[`/${file.path}`] = { hash, size: fromB64(file.base64).length };
      byHash.set(hash, file);
    }
    const session = await call<{ jwt: string; buckets?: string[][] }>(`${ns}/${script}/assets-upload-session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ manifest }) });
    let completion = session.jwt;
    for (const bucket of session.buckets ?? []) {
      const form = new FormData();
      for (const hash of bucket) {
        const file = byHash.get(hash);
        if (file) form.append(hash, new File([file.base64], hash, { type: mimeOf(file.path) }));
      }
      const r = await call<{ jwt?: string }>(`${api}/accounts/${cfg.accountId}/workers/assets/upload?base64=true`, { method: "POST", body: form }, session.jwt);
      if (r?.jwt) completion = r.jwt;
    }
    return completion;
  }

  async function upload(script: string, ctx: DeployContext): Promise<void> {
    const art = ctx.artifact;
    if (!art) throw new Error("No build to deploy");
    const bindings: unknown[] = Object.entries(ctx.vars ?? {}).map(([name, text]) => ({ type: "plain_text", name, text }));
    const form = new FormData();
    const metadata: Record<string, unknown> = { compatibility_date: art.compatibilityDate, bindings, tags: [`app:${ctx.app.slug}`, `repo:${ctx.app.repo}`] };
    if (art.kind === "assets") {
      metadata.main_module = "index.js";
      metadata.assets = { jwt: await uploadAssets(script, art.files), config: { not_found_handling: "single-page-application" } };
      bindings.push({ type: "assets", name: "ASSETS" });
      form.append("index.js", new File([ASSET_WORKER], "index.js", { type: "application/javascript+module" }));
    } else {
      metadata.main_module = art.main;
      for (const file of art.files) {
        if (!/\.(m?js|wasm|map)$/.test(file.path)) continue;
        const type = file.path.endsWith(".wasm") ? "application/wasm" : file.path.endsWith(".map") ? "application/source-map" : "application/javascript+module";
        form.append(file.path, new File([fromB64(file.base64)], file.path, { type }));
      }
    }
    form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
    await call(`${ns}/${script}`, { method: "PUT", body: form });
  }

  const deploy = async (ctx: DeployContext, pr: number | null): Promise<DeployResult> => {
    const host = appHost(ctx.app.slug, pr, cfg.appsDomain);
    await upload(scriptName(host.slice(0, -cfg.appsDomain.length - 1)), ctx);
    return { status: "ready", url: `https://${host}` };
  };

  return {
    kind: "shipwith-cloudflare",
    runsOn: "server",
    needsArtifact: true,
    preview: (ctx) => deploy(ctx, ctx.prNumber ?? 0),
    promote: (ctx) => deploy(ctx, null),
    async teardownPreview(ctx) {
      if (!ctx.prNumber) return;
      const label = appHost(ctx.app.slug, ctx.prNumber, cfg.appsDomain).slice(0, -cfg.appsDomain.length - 1);
      await call(`${ns}/${scriptName(label)}`, { method: "DELETE" }).catch(() => {});
    },
  };
}
