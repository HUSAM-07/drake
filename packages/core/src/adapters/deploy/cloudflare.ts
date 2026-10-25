// The user's own Cloudflare account: we connect it, they own the deploys. Steps run next to the
// checked-out code (their runner or their Computer) with their account-scoped API token: a PR gets
// `wrangler versions upload --preview-alias pr-<n>` (a preview URL, production untouched) and the
// merge gets `wrangler deploy`. A repo without a Wrangler config is deployed as static assets.
import { COMPATIBILITY_DATE, detectApp, outputDir } from "../build";
import type { DeployContext, DeployResult, DeployTarget } from "../deploy";
import { shq } from "../process";

export interface CloudflareAccountConfig {
  apiToken: string;
  accountId: string;
}

const WRANGLER = "npx -y wrangler@4";
const urlIn = (text: string) => text.match(/https:\/\/[^\s"'<>]+\.workers\.dev[^\s"'<>]*/g)?.pop() ?? text.match(/https:\/\/[^\s"'<>]+/g)?.pop() ?? null;

export function cloudflareAccount(cfg: CloudflareAccountConfig): DeployTarget {
  async function run(ctx: DeployContext, verb: (config: string) => string): Promise<DeployResult> {
    const { host, workdir } = ctx;
    if (!host || !workdir) throw new Error("The Cloudflare deploy runs next to the code; no host given");
    const app = await detectApp(host, workdir);
    const env = { CLOUDFLARE_API_TOKEN: cfg.apiToken, CLOUDFLARE_ACCOUNT_ID: cfg.accountId };
    for (const step of app.steps.filter((s) => !s.includes("--dry-run"))) {
      const r = await host.exec(step, { cwd: workdir, timeoutMs: 10 * 60_000 });
      if (r.exitCode !== 0) return { status: "failed", url: null, detail: `${step}: ${(r.stderr || r.stdout).slice(-1500)}` };
    }
    let config = app.wranglerConfig;
    if (!config) {
      // Static site: a generated config that serves the build output as Workers static assets.
      const dir = app.dir || (await outputDir(host, workdir));
      const generated = JSON.stringify({ name: ctx.app.slug, compatibility_date: COMPATIBILITY_DATE, assets: { directory: `./${dir}`, not_found_handling: "single-page-application" } });
      await host.exec(`printf %s ${shq(generated)} > .shipwith-wrangler.json`, { cwd: workdir });
      config = ".shipwith-wrangler.json";
    }
    const vars = Object.entries(ctx.vars ?? {})
      .map(([k, v]) => `--var ${shq(`${k}:${v}`)}`)
      .join(" ");
    const r = await host.exec(`${verb(config)} ${vars}`.trim(), { cwd: workdir, env, timeoutMs: 10 * 60_000 });
    const out = `${r.stdout}\n${r.stderr}`;
    if (r.exitCode !== 0) return { status: "failed", url: null, detail: out.slice(-1500) };
    return { status: "ready", url: urlIn(out), detail: out.slice(-500) };
  }

  return {
    kind: "cloudflare",
    runsOn: "host",
    needsArtifact: false,
    preview: (ctx) => run(ctx, (c) => `${WRANGLER} versions upload --config ${shq(c)} --preview-alias pr-${ctx.prNumber ?? 0}`),
    promote: (ctx) => run(ctx, (c) => `${WRANGLER} deploy --config ${shq(c)}`),
  };
}
