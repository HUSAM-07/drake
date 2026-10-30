#!/usr/bin/env node
// Runs scripts/e2e.mjs unattended (locally or in CI): throwaway keys and secrets, a fresh local
// D1/R2/DO state, the fixture and `wrangler dev --env dev` on their own ports, then one e2e
// process per suite. Never writes apps/server/.dev.vars (given --env-file, wrangler ignores it).
//   node scripts/e2e-ci.mjs
//   E2E_SUITES=providers,coding E2E_PORT=8797 E2E_FAKE_PORT=8796 node scripts/e2e-ci.mjs
// The coding, subscription and pipeline-v2 suites spawn the CLI: build it first (pnpm --filter shipwith build).
// Supabase needs Postgres (fake-supabase.mjs), so it stays a local-only run of e2e.mjs.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const server = join(root, "apps/server");
const wrangler = join(server, "node_modules/.bin/wrangler");
const suites = (process.env.E2E_SUITES ?? "providers,coding,subscription,social,pipeline-v2").split(",").map((s) => s.trim()).filter(Boolean);
const port = Number(process.env.E2E_PORT ?? 8797);
const fakePort = Number(process.env.E2E_FAKE_PORT ?? 8796);
const BASE = `http://127.0.0.1:${port}`;
const FAKE = `http://127.0.0.1:${fakePort}`;
const startTimeout = Number(process.env.E2E_START_TIMEOUT_MS ?? 180_000);
const suiteTimeout = Number(process.env.E2E_SUITE_TIMEOUT_MS ?? 600_000);

function portFree(p) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(false));
    s.listen(p, "127.0.0.1", () => s.close(() => resolve(true)));
  });
}

const known = ["providers", "coding", "subscription", "social", "pipeline-v2"];
const unknown = suites.filter((s) => !known.includes(s));
const preflight = unknown.length
  ? `unknown suite(s): ${unknown.join(", ")} (one of ${known.join(", ")})`
  : suites.some((s) => s === "coding" || s === "subscription" || s === "pipeline-v2") && !existsSync(join(root, "apps/cli/dist/index.js"))
    ? "the coding, subscription and pipeline-v2 suites run the CLI: build it first (pnpm --filter shipwith build)"
    : null;
const busy = preflight ? [] : (await Promise.all([port, fakePort].map(async (p) => ((await portFree(p)) ? null : p)))).filter(Boolean);
if (preflight || busy.length) {
  console.error(`e2e-ci: ${preflight ?? `port ${busy.join(", ")} in use (set E2E_PORT / E2E_FAKE_PORT)`}`);
  process.exit(1);
}

const tmp = mkdtempSync(join(tmpdir(), "shipwith-e2e-"));
const state = join(tmp, "state");
// The fixture's and the runners' own temp dirs (bare git repos, runner homes) land here too.
const childTmp = join(tmp, "tmp");
mkdirSync(childTmp);
const children = [];
const logs = {};

// ---------------------------------------------------------------- throwaway keys and secrets
const rand = (n = 24) => crypto.randomBytes(n).toString("hex");
// PKCS#1, as GitHub hands out an app key; the fixture verifies app JWTs with the public half.
const gh = crypto.generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const ghPub = join(tmp, "github-app.pub.pem");
writeFileSync(ghPub, gh.publicKey);
// Apple's .p8: an EC P-256 PKCS#8 key; the fixture checks the ES256 client_secret against it.
const apple = crypto.generateKeyPairSync("ec", { namedCurve: "P-256", privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const internalSecret = rand();
const webhookSecret = rand();

// Every value the fixtures expect (see fake-openrouter.mjs, fake-coding.mjs and e2e.mjs).
const vars = {
  PUBLIC_URL: BASE,
  OPENROUTER_BASE_URL: FAKE,
  TELEGRAM_API_URL: `${FAKE}/telegram`,
  SLACK_API_URL: `${FAKE}/slack`,
  INTERNAL_SECRET: internalSecret,
  ENCRYPTION_KEY: rand(32),
  GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
  GOOGLE_TEST_BASE: `${FAKE}/google`,
  SUPABASE_API_BASE: `${FAKE}/supabase`,
  APPLE_TEAM_ID: "TESTTEAM01",
  APPLE_KEY_ID: "TESTKEY001",
  APPLE_SERVICES_ID: "si.shipwith.test",
  APPLE_PRIVATE_KEY: apple.privateKey,
  APPLE_TEST_BASE: `${FAKE}/apple`,
  GITHUB_APP_ID: "4242",
  GITHUB_APP_SLUG: "shipwith-test",
  GITHUB_APP_PRIVATE_KEY: gh.privateKey,
  GITHUB_WEBHOOK_SECRET: webhookSecret,
  GITHUB_API_BASE: `${FAKE}/github`,
  GITHUB_WEB_BASE: `${FAKE}/githubweb`,
  GITHUB_APP_CLIENT_ID: "Iv-test-client",
  GITHUB_APP_CLIENT_SECRET: `test-client-secret-${rand(8)}`,
  CF_ACCOUNT_ID: rand(16),
  CF_API_TOKEN: "cf-test-token",
  WFP_NAMESPACE: "shipwith-apps",
  APPS_DOMAIN: "apps.test",
  CF_API_BASE: `${FAKE}/cf`,
  VERCEL_API_BASE: `${FAKE}/vercel`,
  ANTHROPIC_API_BASE: `${FAKE}/anthropic`,
  OPENAI_API_BASE: `${FAKE}/openai/v1`,
  XAI_API_BASE: `${FAKE}/xai/v1`,
  PROXY_URL_ALLOW: FAKE,
};
const envFile = join(tmp, "server.env");
// dotenv: double quotes expand \n, so each PEM stays on one line.
writeFileSync(envFile, Object.entries(vars).map(([k, v]) => `${k}="${v.trim().replace(/\n/g, "\\n")}"`).join("\n") + "\n", { mode: 0o600 });

// ---------------------------------------------------------------- processes
function start(name, cmd, args, opts) {
  const log = join(tmp, `${name}.log`);
  const out = createWriteStream(log);
  // Its own process group, so wrangler's workerd goes down with it.
  const child = spawn(cmd, args, { ...opts, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.pipe(out);
  child.stderr.pipe(out);
  logs[name] = log;
  children.push(child);
  return child;
}

/** Signals a child's whole process group (every child is started detached). */
function kill(child, sig) {
  try {
    process.kill(-child.pid, sig);
  } catch {}
}

const stopAll = () => children.filter((c) => c.exitCode === null && c.signalCode === null).forEach((c) => kill(c, "SIGTERM"));
const forceStop = () => children.forEach((c) => kill(c, "SIGKILL"));

const exited = (child) => new Promise((resolve) => (child.exitCode !== null || child.signalCode !== null ? resolve() : child.once("exit", () => resolve())));

async function shutdown() {
  stopAll();
  const grace = new Promise((r) => setTimeout(r, 5000).unref());
  await Promise.race([Promise.all(children.map(exited)), grace]);
  forceStop();
}

function tail(name, lines = 80) {
  try {
    return readFileSync(logs[name], "utf8").split("\n").slice(-lines).join("\n");
  } catch {
    return "(no log)";
  }
}

function printLogs() {
  for (const name of Object.keys(logs)) console.log(`\n---------------- ${name} (last 80 lines of ${logs[name]})\n${tail(name)}`);
}

function run(cmd, args, opts) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { ...opts, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("exit", (code) => resolve({ code, out }));
  });
}

/** Polls until `check` passes, failing early if `child` dies. A deadline, not a fixed sleep. */
async function ready(label, child, check) {
  const deadline = Date.now() + startTimeout;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) throw new Error(`${label} exited (${child.exitCode ?? child.signalCode}) before it was ready`);
    try {
      if (await check()) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`${label} not ready after ${startTimeout / 1000}s`);
}

function suite(name) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, [join(root, "scripts/e2e.mjs")], {
      cwd: root,
      stdio: "inherit",
      // Its own group too, so a timeout also takes down the runner it spawned.
      detached: true,
      env: { ...process.env, TMPDIR: childTmp, SHIPWITH_URL: BASE, FAKE_URL: FAKE, E2E_ONLY: name, E2E_INTERNAL_SECRET: internalSecret, E2E_GITHUB_WEBHOOK_SECRET: webhookSecret },
    });
    children.push(child);
    const timer = setTimeout(() => {
      console.log(`\n${name}: timed out after ${suiteTimeout / 1000}s`);
      kill(child, "SIGKILL");
    }, suiteTimeout);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ name, ok: code === 0, seconds: (Date.now() - t0) / 1000 });
    });
  });
}

// ---------------------------------------------------------------- main
async function main() {
  // The assets directory must exist; the API suites don't need the web build in it.
  mkdirSync(join(server, "public"), { recursive: true });

  const t0 = Date.now();
  const wenv = { ...process.env, WRANGLER_SEND_METRICS: "false" };
  for (const k of ["CLOUDFLARE_INCLUDE_PROCESS_ENV", "CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV"]) delete wenv[k];
  const mig = await run(wrangler, ["d1", "migrations", "apply", "DB", "--local", "--env", "dev", "--persist-to", state], { cwd: server, env: wenv });
  if (mig.code !== 0) throw new Error(`migrations failed:\n${mig.out}`);

  const fake = start("fake-openrouter", process.execPath, [join(root, "scripts/fake-openrouter.mjs")], {
    cwd: root,
    env: { ...process.env, TMPDIR: childTmp, PORT: String(fakePort), FAKE_SHIPWITH_URL: BASE, FAKE_GITHUB_APP_KEY_FILE: ghPub, APPLE_PRIVATE_KEY: apple.privateKey },
  });
  const dev = start("wrangler", wrangler, ["dev", "--env", "dev", "--ip", "127.0.0.1", "--port", String(port), "--persist-to", state, "--env-file", envFile, "--show-interactive-dev-session=false"], { cwd: server, env: wenv });
  await ready("fake-openrouter", fake, async () => (await fetch(`${FAKE}/outbox`)).ok);
  await ready("wrangler dev", dev, async () => (await (await fetch(`${BASE}/api/health`)).json()).name === "shipwith");
  console.log(`server up in ${((Date.now() - t0) / 1000).toFixed(1)}s (${BASE}, fixture ${FAKE}, state ${state})`);

  const results = [];
  for (const name of suites) {
    console.log(`\n================ ${name}`);
    results.push(await suite(name));
  }
  console.log("\n================ summary");
  for (const r of results) console.log(`  ${r.ok ? "✓" : "✗"} ${r.name} (${r.seconds.toFixed(1)}s)`);
  return results.every((r) => r.ok);
}

let passed = false;
const onSignal = async () => {
  await shutdown();
  process.exit(130);
};
process.on("SIGINT", onSignal);
process.on("SIGTERM", onSignal);
try {
  passed = await main();
} catch (err) {
  console.error(`\ne2e-ci: ${err.message}`);
}
if (!passed) printLogs();
await shutdown();
if (passed) rmSync(tmp, { recursive: true, force: true });
else console.log(`\nkept ${tmp} for debugging`);
process.exit(passed ? 0 : 1);
