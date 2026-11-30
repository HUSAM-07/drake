#!/usr/bin/env node
// Generates the shipwith brand assets from one geometry: the SVG and PNG icons in
// apps/web/public/brand/, the favicon, the paths the web app's <Logo> draws
// (apps/web/src/components/logo-paths.ts), and the Mac app's icon, menu bar icon and DMG
// background (apps/desktop/build, apps/desktop/assets). PNGs are rasterised here, so there's no
// image-tool dependency.
//   node scripts/brand-assets.mjs
//
// The mark, "Sail": a block hull and a stepped sail on a mast, with a small square pennant at the
// masthead, the accent. Drawn on a 64-unit grid in whole units. Every corner is filleted: outer
// corners 5 units, inner ones 3.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

// The Night palette: near-black tile, near-white mark, and the pennant in the brand Cloudflare orange,
// the same accent the UI uses (--orange in apps/web/src/index.css). It holds on light and dark grounds.
const NIGHT = "#14161c";
const PAPER = "#f4f5f7";
const BRAND = "#ff5e1f";

const R_OUT = 5;
const R_IN = 3;
const R_ACCENT = 2;

/** Body polygons (clockwise, screen coordinates) and the accent square [x, y, side]. */
const SAIL = [
  [30, 14], [34, 14], [34, 22], [42, 22], [42, 30], [50, 30], [50, 38], [30, 38],
];
const HULL = [[6, 42], [58, 42], [50, 54], [14, 54]];
const PENNANT = [20, 14, 8];

// ---------------------------------------------------------------- geometry

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len = (v) => Math.hypot(v[0], v[1]);
const unit = (v) => [v[0] / len(v), v[1] / len(v)];
const r2 = (x) => +x.toFixed(2);

/** Each corner's fillet: the tangent points either side, its arc's radius and centre, and its direction. */
function fillets(pts, rOut, rIn) {
  const k = pts.length;
  return pts.map((v, i) => {
    const p = pts[(i - 1 + k) % k];
    const q = pts[(i + 1) % k];
    const d1 = unit(sub(p, v));
    const d2 = unit(sub(q, v));
    const convex = (v[0] - p[0]) * (q[1] - v[1]) - (v[1] - p[1]) * (q[0] - v[0]) > 0;
    const theta = Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1])));
    // Tangent length t gives a true circular arc; capped so neighbouring fillets never overlap.
    const t = Math.min((convex ? rOut : rIn) / Math.tan(theta / 2), len(sub(p, v)) / 2, len(sub(q, v)) / 2);
    const radius = t * Math.tan(theta / 2);
    const bis = unit([d1[0] + d2[0], d1[1] + d2[1]]);
    const toCentre = Math.hypot(t, radius);
    return { a: [v[0] + d1[0] * t, v[1] + d1[1] * t], b: [v[0] + d2[0] * t, v[1] + d2[1] * t], radius, centre: [v[0] + bis[0] * toCentre, v[1] + bis[1] * toCentre], sweep: convex ? 1 : 0 };
  });
}

/** SVG path data for a filleted polygon. */
function pathData(pts, rOut = R_OUT, rIn = R_IN) {
  const f = fillets(pts, rOut, rIn);
  let d = `M${r2(f[0].b[0])} ${r2(f[0].b[1])}`;
  for (let i = 1; i <= f.length; i++) {
    const c = f[i % f.length];
    d += `L${r2(c.a[0])} ${r2(c.a[1])}A${r2(c.radius)} ${r2(c.radius)} 0 0 ${c.sweep} ${r2(c.b[0])} ${r2(c.b[1])}`;
  }
  return d + "Z";
}

/** The same outline as points (arcs sampled finely), for the rasteriser's point test. */
function outline(pts, rOut = R_OUT, rIn = R_IN) {
  const out = [];
  for (const c of fillets(pts, rOut, rIn)) {
    const a0 = Math.atan2(c.a[1] - c.centre[1], c.a[0] - c.centre[0]);
    let a1 = Math.atan2(c.b[1] - c.centre[1], c.b[0] - c.centre[0]);
    // Clockwise on screen (sweep 1) means increasing angle with y down.
    if (c.sweep && a1 < a0) a1 += 2 * Math.PI;
    if (!c.sweep && a1 > a0) a1 -= 2 * Math.PI;
    for (let s = 0; s <= 12; s++) {
      const a = a0 + ((a1 - a0) * s) / 12;
      out.push([c.centre[0] + c.radius * Math.cos(a), c.centre[1] + c.radius * Math.sin(a)]);
    }
  }
  return out;
}

const square = ([x, y, s]) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

/** Even-odd point-in-polygon test. */
function inside(poly, x, y) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

// The mark's bounds (body and pennant), so layouts centre what's drawn, not the 64 box.
const ALL = [...SAIL, ...HULL, ...square(PENNANT)];
const MARK = {
  x: Math.min(...ALL.map((p) => p[0])),
  y: Math.min(...ALL.map((p) => p[1])),
  w: Math.max(...ALL.map((p) => p[0])) - Math.min(...ALL.map((p) => p[0])),
  h: Math.max(...ALL.map((p) => p[1])) - Math.min(...ALL.map((p) => p[1])),
};
const BODY_D = pathData(SAIL) + pathData(HULL);
const ACCENT_D = pathData(square(PENNANT), R_ACCENT, R_ACCENT);
const BODY_PTS = [outline(SAIL), outline(HULL)];
const ACCENT_PTS = outline(square(PENNANT), R_ACCENT, R_ACCENT);

/** What's at a point: "accent", "body", or null. */
function at(x, y) {
  if (inside(ACCENT_PTS, x, y)) return "accent";
  return BODY_PTS.some((p) => inside(p, x, y)) ? "body" : null;
}

// ---------------------------------------------------------------- layouts

/** Mark alone on a transparent canvas, a small margin around it. */
function markLayout(width) {
  const pad = MARK.h * 0.08;
  const vw = MARK.w + 2 * pad;
  const vh = MARK.h + 2 * pad;
  return { vb: [MARK.x - pad, MARK.y - pad, vw, vh], w: width, h: Math.round((width * vh) / vw) };
}

/** A square tile with the mark centred, `share` of the tile wide. */
function iconLayout(size, share) {
  const side = MARK.w / share;
  const cx = MARK.x + MARK.w / 2;
  const cy = MARK.y + MARK.h / 2;
  return { vb: [cx - side / 2, cy - side / 2, side, side], w: size, h: size };
}
// App icons: full-bleed squares (the platform rounds them). The maskable icon keeps the mark inside
// the safe zone (the centre circle, 80% of the side), so it shrinks a little more.
const ICON = 0.62;
const MASKABLE = 0.5;
const FAVICON = 0.8;

// ---------------------------------------------------------------- SVG

/** colours: body and accent fills, and the tile (none for a transparent mark); rx rounds the tile. */
function svg(layout, { body, accent, tile = null, rx = 0 }) {
  const [x, y, w, h] = layout.vb.map(r2);
  const bg = tile ? `<rect x="${x}" y="${y}" width="${w}" height="${h}"${rx ? ` rx="${r2(w * rx)}"` : ""} fill="${tile}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${layout.w}" height="${layout.h}" role="img" aria-label="shipwith">${bg}<path fill="${body}" d="${BODY_D}"/><path fill="${accent}" d="${ACCENT_D}"/></svg>\n`;
}

// ---------------------------------------------------------------- PNG

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

function raster(layout, { body, accent, tile = null }, ss = 6) {
  const [vx, vy, vw, vh] = layout.vb;
  const { w, h } = layout;
  const B = hex(body);
  const A = hex(accent);
  const T = tile ? hex(tile) : null;
  const px = Buffer.alloc(w * h * 4);
  const n = ss * ss;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      // Premultiplied sums over the samples: each sample is the body, the accent, the tile or empty.
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const hit = at(vx + ((i + (sx + 0.5) / ss) / w) * vw, vy + ((j + (sy + 0.5) / ss) / h) * vh);
          const c = hit === "accent" ? A : hit === "body" ? B : T;
          if (c) (r += c[0]), (g += c[1]), (b += c[2]), a++;
        }
      const o = (j * w + i) * 4;
      if (a) px.set([Math.round(r / a), Math.round(g / a), Math.round(b / a), Math.round((a / n) * 255)], o);
    }
  }
  return png(w, h, px);
}

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// ---------------------------------------------------------------- write

const ON_DARK = { body: PAPER, accent: BRAND };
const ON_LIGHT = { body: NIGHT, accent: BRAND };
const DARK_ICON = { ...ON_DARK, tile: NIGHT };
const LIGHT_ICON = { ...ON_LIGHT, tile: PAPER };

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const out = path.join(root, "apps/web/public/brand");
fs.mkdirSync(out, { recursive: true });
const write = (file, data) => {
  fs.writeFileSync(file, data);
  console.log(`${path.relative(root, file)}  ${(data.length / 1024).toFixed(1)} KB`);
};

// Vector. "white" and "black" are the marks for dark and light grounds (names kept from the old set).
write(path.join(out, "shipwith-mark-white.svg"), svg(markLayout(492), ON_DARK));
write(path.join(out, "shipwith-mark-black.svg"), svg(markLayout(492), ON_LIGHT));
write(path.join(out, "shipwith-icon.svg"), svg(iconLayout(512, ICON), DARK_ICON));
write(path.join(out, "shipwith-icon-light.svg"), svg(iconLayout(512, ICON), LIGHT_ICON));
// The favicon: a rounded tile with the mark larger, so it reads at 16px.
write(path.join(root, "apps/web/public/favicon.svg"), svg({ ...iconLayout(64, FAVICON), w: undefined, h: undefined }, { ...DARK_ICON, rx: 0.22 }).replace(' width="undefined" height="undefined"', ""));
// Raster. 120×120 is the size Google's OAuth consent screen asks for; 180 is the iOS home screen
// icon; 192 and 512 are the PWA manifest's "any" icons, the maskable ones keep the mark in the safe zone.
for (const size of [120, 180, 192, 512, 1024]) write(path.join(out, `shipwith-icon-${size}.png`), raster(iconLayout(size, ICON), DARK_ICON, size > 512 ? 4 : 6));
for (const size of [192, 512]) write(path.join(out, `shipwith-icon-maskable-${size}.png`), raster(iconLayout(size, MASKABLE), DARK_ICON));
write(path.join(out, "shipwith-icon-light-512.png"), raster(iconLayout(512, ICON), LIGHT_ICON));
write(path.join(out, "shipwith-mark-white-1024.png"), raster(markLayout(1024), ON_DARK, 4));
write(path.join(out, "shipwith-mark-black-1024.png"), raster(markLayout(1024), ON_LIGHT, 4));

// The web app draws the same paths (<Logo> in components/ui.tsx).
write(
  path.join(root, "apps/web/src/components/logo-paths.ts"),
  Buffer.from(
    `// The shipwith mark ("Sail"). Generated by scripts/brand-assets.mjs; edit the geometry there and regenerate.\n` +
      `/** The mark's bounds on its 64-unit grid: x, y, width, height. */\n` +
      `export const LOGO_BOX = [${MARK.x}, ${MARK.y}, ${MARK.w}, ${MARK.h}] as const;\n` +
      `/** The hull and sail. */\n` +
      `export const LOGO_BODY = "${BODY_D}";\n` +
      `/** The pennant: the accent square. */\n` +
      `export const LOGO_ACCENT = "${ACCENT_D}";\n`,
  ),
);

// ---------------------------------------------------------------- Mac app (apps/desktop)

/** A w×h PNG where `colour(x, y)` (pixel space) is a hex colour or null; `ss`×`ss` samples per pixel. */
function rasterBy(w, h, colour, ss = 4) {
  const px = Buffer.alloc(w * h * 4);
  const cache = new Map();
  const rgb = (c) => cache.get(c) ?? (cache.set(c, hex(c)), cache.get(c));
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const c = colour(i + (sx + 0.5) / ss, j + (sy + 0.5) / ss);
          if (!c) continue;
          const [cr, cg, cb] = rgb(c);
          (r += cr), (g += cg), (b += cb), a++;
        }
      if (a) px.set([Math.round(r / a), Math.round(g / a), Math.round(b / a), Math.round((a / (ss * ss)) * 255)], (j * w + i) * 4);
    }
  return png(w, h, px);
}

const inRoundRect = (x, y, rx, ry, w, h, r) => {
  if (x < rx || y < ry || x > rx + w || y > ry + h) return false;
  const cx = Math.max(rx + r, Math.min(x, rx + w - r));
  const cy = Math.max(ry + r, Math.min(y, ry + h - r));
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};

/**
 * The macOS app icon at `size`: Apple's pre-Tahoe grid, a rounded tile 824/1024 of the canvas with
 * a 100/1024 transparent inset (macOS 26 crops anything that fills the canvas), the mark centred.
 */
function macIcon(size, ss) {
  const inset = (size * 100) / 1024;
  const side = size - 2 * inset;
  const [vx, vy, vw] = iconLayout(side, ICON).vb;
  return rasterBy(size, size, (x, y) => {
    if (!inRoundRect(x, y, inset, inset, side, side, side * 0.225)) return null;
    const hit = at(vx + ((x - inset) / side) * vw, vy + ((y - inset) / side) * vw);
    return hit === "accent" ? BRAND : hit === "body" ? PAPER : NIGHT;
  }, ss);
}

/** The menu bar icon: the mark alone, black on transparent (a template image; macOS tints it). */
function trayIcon(height) {
  const lay = markLayout(1);
  const [vx, vy, vw, vh] = lay.vb;
  const width = Math.round((height * vw) / vh);
  return rasterBy(width, height, (x, y) => (at(vx + (x / width) * vw, vy + (y / height) * vh) ? "#000000" : null), 6);
}

/**
 * The DMG window's background: Paper (Finder labels the icons in dark text), with an arrow from the
 * app (x 166) to Applications (x 474).
 */
function dmgBackground(scale) {
  const shaft = [[244, 211], [384, 211], [384, 217], [244, 217]];
  const head = [[380, 200], [404, 214], [380, 228]];
  return rasterBy(640 * scale, 432 * scale, (x, y) => {
    const [ux, uy] = [x / scale, y / scale];
    return inside(shaft, ux, uy) || inside(head, ux, uy) ? "#b9bec8" : PAPER;
  }, 4);
}

const desktop = path.join(root, "apps/desktop");
const iconset = path.join(desktop, "build/icon.iconset");
fs.mkdirSync(iconset, { recursive: true });
fs.mkdirSync(path.join(desktop, "assets"), { recursive: true });
for (const pt of [16, 32, 128, 256, 512]) {
  write(path.join(iconset, `icon_${pt}x${pt}.png`), macIcon(pt, 6));
  write(path.join(iconset, `icon_${pt}x${pt}@2x.png`), macIcon(pt * 2, pt * 2 >= 512 ? 3 : 6));
}
write(path.join(desktop, "build/icon.png"), fs.readFileSync(path.join(iconset, "icon_512x512@2x.png")));
write(path.join(desktop, "assets/trayTemplate.png"), trayIcon(16));
write(path.join(desktop, "assets/trayTemplate@2x.png"), trayIcon(32));
write(path.join(desktop, "build/dmg-background.png"), dmgBackground(1));
write(path.join(desktop, "build/dmg-background@2x.png"), dmgBackground(2));
// .icns and the two-resolution .tiff the DMG uses come from macOS's own tools.
if (process.platform === "darwin") {
  const { execFileSync } = await import("node:child_process");
  execFileSync("iconutil", ["-c", "icns", iconset, "-o", path.join(desktop, "build/icon.icns")]);
  execFileSync("tiffutil", ["-cathidpicheck", path.join(desktop, "build/dmg-background.png"), path.join(desktop, "build/dmg-background@2x.png"), "-out", path.join(desktop, "build/dmg-background.tiff")]);
  console.log("apps/desktop/build/icon.icns, dmg-background.tiff");
} else console.log("Not on macOS: run this on a Mac to rebuild icon.icns and dmg-background.tiff.");
fs.rmSync(iconset, { recursive: true, force: true });

export { at, MARK, BODY_D, ACCENT_D, NIGHT, PAPER, BRAND };
