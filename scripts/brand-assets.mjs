#!/usr/bin/env node
// Generates the shipwith brand assets (apps/web/public/brand/) from one geometry: SVGs, plus
// anti-aliased PNGs rasterised here so there's no image-tool dependency.
//   node scripts/brand-assets.mjs
//
// The mark: a cross split into four pieces by a thin gap, the horizontal arm longer on the right,
// each piece's inner corner rounded so the centre opens into a four-point star. Units are
// measured from the reference artwork (2 units = 1px there); the cross centre is the origin.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const GAP = 4; // half the gap between pieces
const BAR = 41; // half the bar thickness, gap included (stroke = BAR - GAP = 37)
const TOP = 79; // stem tip above / below the centre
const LEFT = 90; // left arm tip
const RIGHT = 156; // right arm tip
const R = 24; // inner corner radius
const C = GAP + R; // inner corner arc centre, on both axes

/** The four pieces, clockwise from top left. Each inner corner is a quarter circle (sweep 1). */
const PIECES = [
  `M${-BAR} ${-TOP}H${-GAP}V${-C}A${R} ${R} 0 0 1 ${-C} ${-GAP}H${-LEFT}V${-BAR}H${-BAR}Z`,
  `M${GAP} ${-TOP}H${BAR}V${-BAR}H${RIGHT}V${-GAP}H${C}A${R} ${R} 0 0 1 ${GAP} ${-C}Z`,
  `M${GAP} ${C}A${R} ${R} 0 0 1 ${C} ${GAP}H${RIGHT}V${BAR}H${BAR}V${TOP}H${GAP}Z`,
  `M${-LEFT} ${GAP}H${-C}A${R} ${R} 0 0 1 ${-GAP} ${C}V${TOP}H${-BAR}V${BAR}H${-LEFT}Z`,
];
const MARK = { x: -LEFT, y: -TOP, w: LEFT + RIGHT, h: 2 * TOP };

/** Same shape as PIECES, as a point test (for the rasteriser). */
function inMark(x, y) {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ax < GAP || ay < GAP) return false;
  const arm = x < 0 ? LEFT : RIGHT;
  if (!((ax <= BAR && ay <= TOP) || (ay <= BAR && ax <= arm))) return false;
  return !(ax < C && ay < C && (ax - C) ** 2 + (ay - C) ** 2 > R * R);
}

// ---------------------------------------------------------------- layouts

/** Mark alone on a transparent canvas, a small margin around it. */
function markLayout(width) {
  const pad = MARK.h * 0.08;
  const vw = MARK.w + 2 * pad;
  const vh = MARK.h + 2 * pad;
  return { vb: [MARK.x - pad, MARK.y - pad, vw, vh], w: width, h: Math.round((width * vh) / vw) };
}

/** App icon: the mark centred (by its bounds) on a square tile, inside the circle crops apply. */
function iconLayout(size) {
  const side = MARK.w / 0.58;
  const cx = MARK.x + MARK.w / 2;
  const cy = MARK.y + MARK.h / 2;
  return { vb: [cx - side / 2, cy - side / 2, side, side], w: size, h: size };
}

// ---------------------------------------------------------------- SVG

function svg(layout, fg, bg) {
  const [x, y, w, h] = layout.vb.map((n) => +n.toFixed(2));
  const tile = bg ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${bg}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${layout.w}" height="${layout.h}" role="img" aria-label="shipwith">${tile}<path fill="${fg}" d="${PIECES.join("")}"/></svg>\n`;
}

// ---------------------------------------------------------------- PNG

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

function raster(layout, fg, bg, ss = 6) {
  const [vx, vy, vw, vh] = layout.vb;
  const { w, h } = layout;
  const [fr, fg2, fb] = hex(fg);
  const back = bg ? hex(bg) : null;
  const px = Buffer.alloc(w * h * 4);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      let hit = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) if (inMark(vx + ((i + (sx + 0.5) / ss) / w) * vw, vy + ((j + (sy + 0.5) / ss) / h) * vh)) hit++;
      const a = hit / (ss * ss);
      const o = (j * w + i) * 4;
      if (back) {
        px[o] = Math.round(back[0] + (fr - back[0]) * a);
        px[o + 1] = Math.round(back[1] + (fg2 - back[1]) * a);
        px[o + 2] = Math.round(back[2] + (fb - back[2]) * a);
        px[o + 3] = 255;
      } else {
        px.set([fr, fg2, fb, Math.round(a * 255)], o);
      }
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

const BLACK = "#000000";
const WHITE = "#ffffff";
const out = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../apps/web/public/brand");
fs.mkdirSync(out, { recursive: true });
const write = (name, data) => {
  fs.writeFileSync(path.join(out, name), data);
  console.log(`${name}  ${(data.length / 1024).toFixed(1)} KB`);
};

// Vector
write("shipwith-mark-white.svg", svg(markLayout(492), WHITE));
write("shipwith-mark-black.svg", svg(markLayout(492), BLACK));
write("shipwith-icon.svg", svg(iconLayout(512), WHITE, BLACK));
write("shipwith-icon-light.svg", svg(iconLayout(512), BLACK, WHITE));
// The web app's favicon: the dark icon on a rounded tile, the mark larger so it reads at 16px.
{
  const side = MARK.w / 0.74;
  const [x, y] = [MARK.x + MARK.w / 2 - side / 2, MARK.y + MARK.h / 2 - side / 2].map((n) => +n.toFixed(2));
  const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${+side.toFixed(2)} ${+side.toFixed(2)}"><rect x="${x}" y="${y}" width="${+side.toFixed(2)}" height="${+side.toFixed(2)}" rx="${+(side * 0.22).toFixed(2)}" fill="${BLACK}"/><path fill="${WHITE}" d="${PIECES.join("")}"/></svg>\n`;
  fs.writeFileSync(path.join(out, "../favicon.svg"), favicon);
  console.log("../favicon.svg");
}
// Raster. 120×120 is the size Google's OAuth consent screen asks for; 180 is the iOS home screen
// icon; 192 and 512 are the PWA manifest's icons (the mark sits inside the maskable safe zone).
for (const size of [120, 180, 192, 512, 1024]) write(`shipwith-icon-${size}.png`, raster(iconLayout(size), WHITE, BLACK, size > 512 ? 4 : 6));
write("shipwith-icon-light-512.png", raster(iconLayout(512), BLACK, WHITE));
write("shipwith-mark-white-1024.png", raster(markLayout(1024), WHITE, null, 4));
write("shipwith-mark-black-1024.png", raster(markLayout(1024), BLACK, null, 4));

export { inMark, MARK };
