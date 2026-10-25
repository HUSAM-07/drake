// Builds a checked-out repo into a BuildArtifact on its host (the runner or the Computer), so the
// server can upload it without our Cloudflare token ever entering the sandbox where user code runs.
//
// Detection, in order: a Wrangler config with `main` (bundled with `wrangler deploy --dry-run`);
// a package.json build script (its dist/build/out/public output); a static site (index.html).
import type { BuildArtifact } from "./deploy";
import { shq, type ProcessHost } from "./process";

const OUTPUT_DIRS = ["dist", "build", "out", "public", "_site"];
const MAX_FILES = 2000;
const MAX_BYTES = 25 * 1024 * 1024;
export const COMPATIBILITY_DATE = "2026-10-01";

export interface Detected {
  kind: "worker" | "assets";
  /** Shell steps to run first (install + build). */
  steps: string[];
  /** worker: the dry-run output dir; assets: the static dir, relative to the repo. */
  dir: string;
  wranglerConfig: string | null;
}

async function exists(host: ProcessHost, cwd: string, path: string) {
  return (await host.exec(`test -e ${shq(path)}`, { cwd })).exitCode === 0;
}

export async function detectApp(host: ProcessHost, cwd: string): Promise<Detected> {
  let wrangler: string | null = null;
  for (const f of ["wrangler.jsonc", "wrangler.json", "wrangler.toml"]) if (await exists(host, cwd, f)) wrangler = wrangler ?? f;
  const pkg = (await host.exec("cat package.json", { cwd })).stdout;
  let scripts: Record<string, string> = {};
  try {
    scripts = JSON.parse(pkg).scripts ?? {};
  } catch {
    // no package.json
  }
  const install = pkg ? [(await exists(host, cwd, "package-lock.json")) ? "npm ci" : "npm install --no-audit --no-fund"] : [];
  const build = scripts.build ? ["npm run build"] : [];
  if (wrangler) {
    const cfg = (await host.exec(`cat ${shq(wrangler)}`, { cwd })).stdout;
    if (/["']?main["']?\s*[:=]/.test(cfg)) return { kind: "worker", steps: [...install, ...build, `npx -y wrangler@4 deploy --dry-run --outdir .shipwith-build`], dir: ".shipwith-build", wranglerConfig: wrangler };
  }
  // A build's output dir only exists after it runs, so buildArtifact resolves it then.
  if (build.length) return { kind: "assets", steps: [...install, ...build], dir: "", wranglerConfig: wrangler };
  for (const d of OUTPUT_DIRS) if (await exists(host, cwd, `${d}/index.html`)) return { kind: "assets", steps: [], dir: d, wranglerConfig: wrangler };
  return { kind: "assets", steps: [], dir: ".", wranglerConfig: wrangler };
}

export async function outputDir(host: ProcessHost, cwd: string): Promise<string> {
  for (const d of OUTPUT_DIRS) if (await exists(host, cwd, `${d}/index.html`)) return d;
  throw new Error(`The build wrote no index.html to ${OUTPUT_DIRS.join(", ")}`);
}

export async function buildArtifact(host: ProcessHost, cwd: string, log: (line: string) => void = () => {}): Promise<BuildArtifact> {
  const app = await detectApp(host, cwd);
  for (const step of app.steps) {
    log(`$ ${step}`);
    const r = await host.exec(step, { cwd, timeoutMs: 10 * 60_000 });
    if (r.exitCode !== 0) throw new Error(`Build step failed: ${step}\n${(r.stderr || r.stdout).slice(-2000)}`);
  }
  const dir = app.dir || (await outputDir(host, cwd));
  const list = await host.exec(`find . -type f -not -path './node_modules/*' -not -path './.git/*' -not -name '.DS_Store' | head -n ${MAX_FILES + 1}`, { cwd: `${cwd.replace(/\/$/, "")}/${dir}` });
  if (list.exitCode !== 0) throw new Error(`No build output in ${dir}`);
  const paths = list.stdout
    .split("\n")
    .map((p) => p.trim().replace(/^\.\//, ""))
    .filter(Boolean);
  if (paths.length > MAX_FILES) throw new Error(`The build has more than ${MAX_FILES} files`);
  const files: BuildArtifact["files"] = [];
  let bytes = 0;
  for (const p of paths) {
    const base64 = await host.readFileBase64(`${cwd.replace(/\/$/, "")}/${dir === "." ? "" : `${dir}/`}${p}`);
    bytes += (base64.length * 3) / 4;
    if (bytes > MAX_BYTES) throw new Error("The build is larger than 25 MB");
    files.push({ path: p, base64 });
  }
  if (app.kind === "worker") {
    const main = paths.find((p) => /\.(m?js)$/.test(p) && !p.includes("/")) ?? paths.find((p) => /\.(m?js)$/.test(p));
    if (!main) throw new Error("wrangler produced no Worker module");
    return { kind: "worker", files, main, compatibilityDate: COMPATIBILITY_DATE };
  }
  if (!paths.includes("index.html")) throw new Error(`No index.html in ${dir}`);
  return { kind: "assets", files, compatibilityDate: COMPATIBILITY_DATE };
}
