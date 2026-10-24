#!/usr/bin/env node
// Generates the landing-page ASCII art from vector art.
//
// The hero uses scripts/art/ship.svg (original art). The art is rasterised in headless
// Chromium, then each character cell is shaded by coverage (or "depth", a blurred copy of
// the mask so thick parts read darker) and a light from the top-left, mapped onto a
// character ramp.
//
//   node scripts/ascii-art.mjs <art.svg | shape.json> [cols] [coverage|depth] > out.txt
// Without a Playwright install, point it at any Chromium-based browser:
//   PLAYWRIGHT_MODULE=<dir>/node_modules/playwright-core CHROMIUM_PATH=<path to Chrome> node scripts/ascii-art.mjs …
// shape.json = { w, h, d } (viewBox width/height and SVG path data).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const input = readFileSync(process.argv[2], "utf8");
// Either { w, h, d } path JSON, or a full SVG document whose grey levels set glyph density.
const shape = process.argv[2].endsWith(".svg")
  ? { svg: input, w: Number(input.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)[1]), h: Number(input.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)[2]) }
  : JSON.parse(input);
const cols = Number(process.argv[3] ?? 92);
const mode = process.argv[4] ?? "coverage"; // "coverage" keeps fine detail; "depth" adds volume

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const page = await browser.newPage();
const art = await page.evaluate(
  async ({ shape, cols, mode }) => {
    const CW = 8;
    const CH = 17; // monospace cells are ~2.1x taller than wide
    const pad = 0.04;
    const rows = Math.round((cols * CW * (shape.h / shape.w)) / CH) + 1;
    const W = cols * CW;
    const H = rows * CH;
    const scale = Math.min((W * (1 - 2 * pad)) / shape.w, (H * (1 - 2 * pad)) / shape.h);
    const ox = (W - shape.w * scale) / 2;
    const oy = (H - shape.h * scale) / 2;
    const draw = (blur) => {
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const g = c.getContext("2d");
      g.fillStyle = "#000";
      g.fillRect(0, 0, W, H);
      if (blur) g.filter = `blur(${blur}px)`;
      g.setTransform(scale, 0, 0, scale, ox, oy);
      g.fillStyle = "#fff";
      g.fill(new Path2D(shape.d), shape.rule ?? "nonzero");
      return g.getImageData(0, 0, W, H).data;
    };
    let mask;
    let depth;
    if (shape.svg) {
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(shape.svg)}`;
      await img.decode();
      const render = (blur) => {
        const c = document.createElement("canvas");
        c.width = W;
        c.height = H;
        const g = c.getContext("2d");
        g.fillStyle = "#000";
        g.fillRect(0, 0, W, H);
        if (blur) g.filter = `blur(${blur}px)`;
        g.drawImage(img, ox, oy, shape.w * scale, shape.h * scale);
        return g.getImageData(0, 0, W, H).data;
      };
      mask = render(0);
      depth = render(14);
    } else {
      mask = draw(0);
      depth = draw(14);
    }
    const ramp = " .:-=+*#%@";
    const lines = [];
    for (let r = 0; r < rows; r++) {
      let line = "";
      for (let c = 0; c < cols; c++) {
        let cov = 0;
        let dep = 0;
        let n = 0;
        for (let y = r * CH; y < (r + 1) * CH; y += 2) {
          for (let x = c * CW; x < (c + 1) * CW; x += 2) {
            const i = (y * W + x) * 4;
            cov += mask[i] / 255;
            dep += depth[i] / 255;
            n++;
          }
        }
        cov /= n;
        dep /= n;
        if (cov < 0.12) {
          line += " ";
          continue;
        }
        const light = 1 - 0.35 * ((c / cols + r / rows) / 2); // brighter top-left
        const v = mode === "depth" ? Math.min(1, 0.35 * cov + 0.75 * dep * light) : Math.min(1, cov * (0.8 + 0.2 * light));
        line += ramp[Math.max(1, Math.round(v * (ramp.length - 1)))];
      }
      lines.push(line.replace(/\s+$/, ""));
    }
    while (lines.length && !lines[0].trim()) lines.shift();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length));
    return lines.map((l) => l.slice(indent)).join("\n");
  },
  { shape, cols, mode },
);
await browser.close();
process.stdout.write(`${art}\n`);
