#!/usr/bin/env node
// Renders the Open Graph card (scripts/og/og.html, 1200×630) to apps/web/public/og.jpg with the
// local Chrome in headless mode and macOS's sips, so there's nothing to install. A JPEG, because the
// paper grain makes a PNG of it near 1 MB, and some link previews (WhatsApp) skip images over 300 KB.
//   node scripts/og-image.mjs
// CHROME=/path/to/chrome overrides the browser (defaults to Google Chrome on macOS).
import { execFileSync } from "node:child_process";
import { rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "apps/web/public/og.jpg");
const png = path.join(root, "apps/web/public/og.tmp.png");
const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

execFileSync(
  chrome,
  [
    "--headless=new",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "--window-size=1200,630",
    // og.html loads its fonts and the still from the repo by relative path.
    "--allow-file-access-from-files",
    "--virtual-time-budget=3000",
    `--screenshot=${png}`,
    pathToFileURL(path.join(root, "scripts/og/og.html")).href,
  ],
  { stdio: "ignore" },
);
execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "84", png, "--out", out], { stdio: "ignore" });
rmSync(png);
console.log(`wrote ${path.relative(root, out)} (${Math.round(statSync(out).size / 1024)} KB)`);
