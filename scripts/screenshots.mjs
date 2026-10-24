#!/usr/bin/env node
// Capture UI screenshots against a running dev server (wrangler dev + fake-openrouter fixture).
//   node scripts/screenshots.mjs [outDir]
// Needs the `playwright` package resolvable (PLAYWRIGHT_MODULE=/path/to/node_modules/playwright).
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const BASE = process.env.SHIPWITH_URL ?? process.env.DRAKE_URL ?? "http://127.0.0.1:8787";
const out = process.argv[2] ?? "docs/screenshots";
mkdirSync(out, { recursive: true });

async function api(token, method, p, body) {
  const r = await fetch(BASE + p, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function idle(token, botId) {
  for (let i = 0; i < 80; i++) {
    const runs = await api(token, "GET", `/api/bots/${botId}/runs?limit=1`);
    if (runs[0] && ["completed", "skipped", "failed", "cancelled", "waiting_approval"].includes(runs[0].status)) return;
    await sleep(250);
  }
}

// ---- seed a realistic account
const { token } = await api(null, "POST", "/api/auth/signup", { email: `demo-${Date.now()}@shipwith.test`, password: "demo-password-123", name: "Husam", timezone: "Asia/Dubai" });
// Bots need an OpenRouter key (bring your own); the fixture accepts any sk-or- key.
await api(token, "PUT", "/api/keys/openrouter", { key: "sk-or-v1-screenshots-demo" });
const [primary] = await api(token, "GET", "/api/bots");
const researcher = await api(token, "POST", "/api/bots", { name: "Researcher", emoji: "🦉", role: "Deep research specialist. Investigate questions thoroughly and deliver crisp written briefs." });
const engineer = await api(token, "POST", "/api/bots", { name: "Engineer", emoji: "🦖", role: "Software engineer with a Linux computer. Ask before deploying." });
await api(token, "POST", "/api/bots", { name: "Inbox Triage", emoji: "🐝", role: "Watch incoming events. Ignore noise.", section: "Ops" });
for (const text of ["hello shipwith, what can you do?", "please write a file", "remember that I like brevity", "remind me about standup on weekdays"]) {
  await api(token, "POST", `/api/bots/${primary.id}/messages`, { text });
  await idle(token, primary.id);
}
const routines = await api(token, "GET", `/api/bots/${primary.id}/routines`);
if (routines[0]) {
  await api(token, "POST", `/api/bots/${primary.id}/routines/${routines[0].id}/run`);
  await sleep(2500);
}
await api(token, "POST", `/api/bots/${researcher.id}/messages`, { text: "research the best note-taking apps" });
await api(token, "POST", `/api/bots/${engineer.id}/messages`, { text: "deploy the api to staging" });
await idle(token, engineer.id);
await api(token, "POST", "/api/groups", { name: "Launch room", botIds: [primary.id, researcher.id, engineer.id] });

// ---- capture
// GPU rasterization (SwiftShader): the default software path barely blurs backdrop-filter,
// which would make Liquid Glass look see-through in the captures.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--enable-gpu-rasterization", "--ignore-gpu-blocklist"],
});
// `scale` < 2 keeps very tall full-page captures under the GPU's 16k texture limit.
async function shoot(name, url, { width = 1440, height = 900, full = false, theme = "dark", auth = true, before, scale = 2 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: theme });
  if (auth) await ctx.addInitScript((t) => localStorage.setItem("shipwith.token", t), token);
  // shipwith is black by default; light mode is an explicit choice.
  await ctx.addInitScript((t) => localStorage.setItem("shipwith.theme", t), theme);
  const page = await ctx.newPage();
  await page.goto(BASE + url, { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  if (before) await before(page);
  if (full) {
    // Scroll through so scroll-triggered reveals play before a full-page capture.
    const h = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y < h; y += 500) {
      await page.evaluate((yy) => window.scrollTo(0, yy), y);
      await page.waitForTimeout(120);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(600);
  }
  await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: full });
  await ctx.close();
  console.log("  ✓", name);
}

await shoot("landing", "/", { full: true, auth: false });
await shoot("landing-light", "/", { theme: "light", auth: false });
await shoot("landing-mobile", "/", { width: 390, height: 844, full: true, auth: false, scale: 1.4 });
await shoot("login", "/login", { auth: false });
await shoot("app-chat", `/app/bot/${primary.id}`);
await shoot("app-chat-light", `/app/bot/${primary.id}`, { theme: "light" });
await shoot("app-approval", `/app/bot/${engineer.id}`);
await shoot("app-panel-memory", `/app/bot/${primary.id}`, {
  before: async (p) => {
    await p.getByLabel("Bot details").click();
    await p.getByRole("tab", { name: "Memory", exact: true }).click();
    await p.waitForTimeout(500);
  },
});
await shoot("app-panel-routines", `/app/bot/${primary.id}`, {
  before: async (p) => {
    await p.getByLabel("Bot details").click();
    await p.getByRole("tab", { name: "Routines", exact: true }).click();
    await p.waitForTimeout(500);
  },
});
await shoot("app-inbox", "/app/inbox");
await shoot("app-computer", "/app/computer");
await shoot("app-connect", "/app/connect");
await shoot("app-new-bot", `/app/bot/${primary.id}`, { before: async (p) => { await p.getByLabel("New bot").first().click(); await p.waitForTimeout(400); } });
await shoot("app-palette", `/app/bot/${primary.id}`, { before: async (p) => { await p.keyboard.press("Control+k"); await p.waitForTimeout(300); } });
await shoot("app-mobile", `/app/bot/${primary.id}`, { width: 390, height: 844 });
await browser.close();
console.log(`screenshots in ${out}`);
