// The user's own Cloudflare account: we connect it, they own the deploys. Steps run next to the
// checked-out code (their runner or their Computer), with either their account-scoped API token or,
// on a runner, that machine's own `wrangler login` (no token leaves their machine). A PR gets
// `wrangler versions upload --preview-alias pr-<n>` (a preview URL, production untouched) and the
// merge gets `wrangler deploy`. A repo without a Wrangler config is deployed as static assets.
import { COMPATIBILITY_DATE, detectApp, outputDir } from "../build";
import type { DeployContext, DeployResult, DeployTarget } from "../deploy";
import { shq } from "../process";

export interface CloudflareAccountConfig {
  /** null: use the host's own `wrangler login` (runners only). */
  apiToken: string | null;
  accountId: string | null;
}

const WRANGLER = "npx -y wrangler@4";
const URL_RE = /https:\/\/[^\s"'<>]+/g;

/** The preview URL wrangler printed: the alias URL (stable per PR), else the version's own. */
export function previewUrlIn(out: string): string | null {
  return out.match(/Preview Alias URL:\s*(https:\/\/\S+)/)?.[1] ?? out.match(/Preview URL:\s*(https:\/\/\S+)/)?.[1] ?? out.match(URL_RE)?.find((u) => u.includes(".workers.dev")) ?? null;
}

/** The production URL `wrangler deploy` printed: the first trigger under "Deployed …". */
export function deployUrlIn(out: string): string | null {
  const after = out.slice(Math.max(0, out.search(/Deployed .* triggers/)));
  return after.match(URL_RE)?.[0] ?? out.match(URL_RE)?.find((u) => u.includes(".workers.dev")) ?? null;
}

export function cloudflareAccount(cfg: CloudflareAccountConfig): DeployTarget {
  async function run(ctx: DeployContext, verb: (config: string) => string, urlOf: (out: string) => string | null): Promise<DeployResult> {
    const { host, workdir } = ctx;
    if (!host || !workdir) throw new Error("The Cloudflare deploy runs next to the code; no host given");
    const app = await detectApp(host, workdir);
    const env: Record<string, string> = {};
    if (cfg.apiToken) env.CLOUDFLARE_API_TOKEN = cfg.apiToken;
    if (cfg.accountId) env.CLOUDFLARE_ACCOUNT_ID = cfg.accountId;
    for (const step of app.steps.filter((s) => !s.includes("--dry-run"))) {
      const r = await host.exec(step, { cwd: workdir, timeoutMs: 10 * 60_000 });
      if (r.exitCode !== 0) return { status: "failed", url: null, detail: `${step}: ${(r.stderr || r.stdout).slice(-1500)}` };
    }
    let config = app.wranglerConfig;
    // Files we generate are removed afterwards, so a later build pass can't commit them.
    const cleanup: string[] = [];
    if (!config) {
      // Static site: a generated config that serves the build output as Workers static assets.
      const dir = app.dir || (await outputDir(host, workdir));
      const generated = JSON.stringify({ name: ctx.app.slug, compatibility_date: COMPATIBILITY_DATE, assets: { directory: `./${dir}`, not_found_handling: "single-page-application" } });
      await host.exec(`printf %s ${shq(generated)} > .shipwith-wrangler.json`, { cwd: workdir });
      // Serving a folder publishes everything in it: keep git internals, secrets and our config out.
      const ignore = [".git", ".env", ".env.*", "*.pem", "node_modules", ".shipwith-wrangler.json", ".assetsignore"].join("\n");
      const served = `${workdir.replace(/\/$/, "")}/${dir}`;
      if ((await host.exec("test -e .assetsignore", { cwd: served })).exitCode !== 0) {
        await host.exec(`printf '%s\\n' ${shq(ignore)} > .assetsignore`, { cwd: served });
        cleanup.push(`${served}/.assetsignore`);
      }
      config = ".shipwith-wrangler.json";
      cleanup.push(`${workdir.replace(/\/$/, "")}/${config}`);
    }
    const vars = Object.entries(ctx.vars ?? {})
      .map(([k, v]) => `--var ${shq(`${k}:${v}`)}`)
      .join(" ");
    const r = await host.exec(`${verb(config)} ${vars}`.trim(), { cwd: workdir, env, timeoutMs: 10 * 60_000 });
    if (cleanup.length) await host.exec(`rm -f ${cleanup.map(shq).join(" ")}`, { cwd: workdir });
    const out = `${r.stdout}\n${r.stderr}`;
    if (r.exitCode !== 0) return { status: "failed", url: null, detail: out.slice(-1500) };
    return { status: "ready", url: urlOf(out), detail: out.slice(-500) };
  }

  return {
    kind: "cloudflare",
    runsOn: "host",
    needsArtifact: false,
    async preview(ctx) {
      const pr = ctx.prNumber ?? 0;
      const res = await run(ctx, (c) => `${WRANGLER} versions upload --config ${shq(c)} --preview-alias pr-${pr}`, previewUrlIn);
      // Before the app's first production deploy there's no Worker to add a version to, so the
      // preview becomes its own Worker (<app>-pr-<n>) and production stays untouched.
      if (res.status === "failed" && /does not yet exist|run the [`'"]?deploy[`'"]? command first/i.test(res.detail ?? "")) {
        return run(ctx, (c) => `${WRANGLER} deploy --config ${shq(c)} --name ${shq(`${ctx.app.slug}-pr-${pr}`)}`, deployUrlIn);
      }
      return res;
    },
    async promote(ctx) {
      const res = await run(ctx, (c) => `${WRANGLER} deploy --config ${shq(c)}`, deployUrlIn);
      // A preview that had to be its own Worker isn't needed once production is live. Only the one
      // this PR's preview recorded is deleted, never a Worker shipwith didn't create.
      const previewWorker = `${ctx.app.slug}-pr-${ctx.prNumber ?? 0}`;
      if (res.status === "ready" && ctx.prNumber && ctx.host && ctx.previewUrl && new URL(ctx.previewUrl).hostname.startsWith(`${previewWorker}.`)) {
        const env: Record<string, string> = {};
        if (cfg.apiToken) env.CLOUDFLARE_API_TOKEN = cfg.apiToken;
        if (cfg.accountId) env.CLOUDFLARE_ACCOUNT_ID = cfg.accountId;
        await ctx.host.exec(`${WRANGLER} delete --name ${shq(previewWorker)} --force`, { cwd: ctx.workdir, env, timeoutMs: 2 * 60_000 }).catch(() => null);
      }
      return res;
    },
  };
}
