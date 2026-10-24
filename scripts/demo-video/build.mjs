#!/usr/bin/env node
// Builds the Google OAuth verification demo: a real screen recording of shipwith, cut into
// chapters with title cards, captions and a zoom on the client_id, in the shipwith style.
//   node scripts/demo-video/build.mjs --footage ~/Movies/shipwith-raw.mov [--edit scripts/demo-video/edit.mjs] [--out dir]
//
// Cards and captions are HTML rendered to PNG by headless Chrome (Geist embedded); ffmpeg does
// the rest. The timeline lives in edit.mjs. Output: <out>/shipwith-google-oauth-demo.mp4 plus
// <out>/contact-sheet.png for a quick look.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const W = 1920;
const H = 1080;
const FPS = 30;
const XFADE = 0.4;

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const footage = arg("footage") && path.resolve(arg("footage").replace(/^~/, process.env.HOME));
const edit = (await import(pathToFileURL(path.resolve(arg("edit", path.join(HERE, "edit.mjs")))).href)).default;
const OUT = path.resolve(arg("out", path.join(HERE, "out")));
if (!footage || !fs.existsSync(footage)) {
  console.error("usage: build.mjs --footage <recording.mov> [--edit edit.mjs] [--out dir]");
  process.exit(1);
}
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "frames"), { recursive: true });

const run = (bin, args) => {
  const r = spawnSync(bin, args, { encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`${path.basename(bin)} failed:\n${r.stderr.slice(-3000)}`);
  return r.stdout;
};
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

// ---------------------------------------------------------------- look

const C = { black: "#0A0A0A", panel: "#141414", line: "rgba(255,255,255,.12)", text: "#F5F5F4", muted: "#A3A3A0", faint: "#6B6B68", paper: "#F1EEE8", ink: "#1F1F1E" };
const MARK = "M-41 -79H-4V-28A24 24 0 0 1 -28 -4H-90V-41H-41ZM4 -79H41V-41H156V-4H28A24 24 0 0 1 4 -28ZM4 28A24 24 0 0 1 28 4H156V41H41V79H4ZM-90 4H-28A24 24 0 0 1 -4 28V79H-41V41H-90Z";
const mark = (width, fill) => `<svg width="${width}" height="${(width * 158) / 246}" viewBox="-90 -79 246 158"><path fill="${fill}" d="${MARK}"/></svg>`;
const font = (family, file) => `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${fs.readFileSync(path.join(ROOT, "apps/web/src/assets/fonts", file)).toString("base64")}) format("woff2");font-weight:100 900}`;
const FONTS = font("Geist", "Geist-Variable.woff2") + font("Geist Mono", "GeistMono-Variable.woff2");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const dots = `radial-gradient(rgba(255,255,255,.07) 1.2px, transparent 1.3px) 0 0/32px 32px`;
const page = (body, bg = "transparent") => `<!doctype html><meta charset="utf-8"><style>${FONTS}
*{box-sizing:border-box;margin:0}html,body{width:${W}px;height:${H}px;overflow:hidden;background:${bg}}
body{font-family:Geist;color:${C.text};-webkit-font-smoothing:antialiased;letter-spacing:-.02em}
.mono{font-family:"Geist Mono";letter-spacing:.02em}
.chip{display:inline-flex;align-items:center;gap:12px;height:48px;padding:0 20px;border-radius:999px;border:1.5px solid ${C.line};font:500 22px "Geist Mono";color:${C.text}}
.chip i{font-style:normal;color:${C.muted};font-size:18px}
</style><body>${body}</body>`;

/** Renders HTML to a PNG at 2x (cards are zoomed slightly, so they stay crisp). */
function png(name, html, scale = 1) {
  const file = path.join(OUT, "frames", `${name}.html`);
  fs.writeFileSync(file, html);
  const out = file.replace(/\.html$/, ".png");
  run(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000", `--force-device-scale-factor=${scale}`, `--window-size=${W},${H}`, `--screenshot=${out}`, pathToFileURL(file).href]);
  return out;
}

const cards = {
  intro: () =>
    page(
      `<div style="position:absolute;inset:0;display:grid;place-items:center">
        <div style="position:absolute;width:900px;height:900px;border-radius:50%;background:radial-gradient(closest-side,rgba(255,255,255,.16),rgba(255,255,255,.04) 55%,transparent)"></div>
        <div style="position:relative;filter:drop-shadow(0 0 40px rgba(255,255,255,.35))">${mark(300, "#fff")}</div>
      </div>`,
      "#000",
    ),
  title: () =>
    page(
      `<div style="position:absolute;inset:0;background:${dots}"></div>
      <div style="position:absolute;left:150px;top:110px;display:flex;align-items:center;gap:18px">${mark(64, C.text)}<span style="font:600 40px Geist;letter-spacing:-.04em">shipwith</span></div>
      <div style="position:absolute;left:150px;top:300px;width:1600px">
        <div class="mono" style="font-size:24px;color:${C.muted};text-transform:uppercase;letter-spacing:.12em">${esc(edit.kicker)}</div>
        <h1 style="margin-top:28px;font:600 104px/1.02 Geist;letter-spacing:-.045em">${esc(edit.headline)}</h1>
        <p style="margin-top:30px;font:400 36px/1.35 Geist;color:${C.muted};max-width:1300px">${esc(edit.subline)}</p>
        <div style="margin-top:56px;display:flex;flex-wrap:wrap;gap:14px">${edit.scopes.map(([s, cls]) => `<span class="chip">${esc(s)} <i>${esc(cls)}</i></span>`).join("")}</div>
      </div>
      <div class="mono" style="position:absolute;left:150px;bottom:90px;font-size:22px;color:${C.faint}">${esc(edit.app)} · OAuth client ${esc(edit.clientId)}</div>`,
      C.black,
    ),
  chapter: (c, i, n) =>
    page(
      `<div style="position:absolute;inset:0;background:${dots}"></div>
      <div style="position:absolute;left:150px;top:300px;width:1620px">
        <div class="mono" style="font-size:30px;color:${C.faint}">${String(i).padStart(2, "0")} / ${String(n).padStart(2, "0")}</div>
        <h2 style="margin-top:26px;font:600 120px/1 Geist;letter-spacing:-.05em">${esc(c.title)}</h2>
        <p style="margin-top:30px;font:400 40px/1.3 Geist;color:${C.muted};max-width:1400px">${esc(c.sub)}</p>
        ${c.scopes?.length ? `<div style="margin-top:52px;display:flex;gap:14px">${c.scopes.map(([s, cls]) => `<span class="chip">${esc(s)} <i>${esc(cls)}</i></span>`).join("")}</div>` : ""}
      </div>
      <div style="position:absolute;right:150px;bottom:100px;opacity:.9">${mark(70, C.text)}</div>`,
      C.black,
    ),
  outro: () =>
    page(
      `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;color:${C.ink}">
        <div style="display:flex;align-items:center;gap:30px">${mark(190, C.ink)}<span style="font:600 120px Geist;letter-spacing:-.05em">shipwith</span></div>
        <div class="mono" style="margin-top:70px;font-size:28px;line-height:1.9;text-align:center;color:#55534F">${edit.outro.map(esc).join("<br>")}</div>
      </div>`,
      C.paper,
    ),
};

// ---------------------------------------------------------------- footage layout

const probe = JSON.parse(run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", footage])).streams[0];
// The window: the recording fitted into 1640 × 900 at the top, captions underneath.
const box = { w: 1640, h: 900, top: 36 };
const fit = Math.min(box.w / probe.width, box.h / probe.height);
const win = { w: Math.round((probe.width * fit) / 2) * 2, h: Math.round((probe.height * fit) / 2) * 2 };
win.x = Math.round((W - win.w) / 2);
win.y = box.top + Math.round((box.h - win.h) / 2);

/** Everything around the recording: field, rounded window edge, shadow. The window itself is a hole. */
const frame = () =>
  page(
    `<svg width="${W}" height="${H}" style="position:absolute;inset:0"><defs><mask id="m"><rect width="${W}" height="${H}" fill="#fff"/><rect x="${win.x}" y="${win.y}" width="${win.w}" height="${win.h}" rx="18" fill="#000"/></mask>
      <pattern id="d" width="32" height="32" patternUnits="userSpaceOnUse"><circle cx="16" cy="16" r="1.2" fill="rgba(255,255,255,.07)"/></pattern></defs>
      <g mask="url(#m)"><rect width="${W}" height="${H}" fill="${C.black}"/><rect width="${W}" height="${H}" fill="url(#d)"/></g>
      <rect x="${win.x - 0.75}" y="${win.y - 0.75}" width="${win.w + 1.5}" height="${win.h + 1.5}" rx="18.5" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="1.5"/></svg>`,
  );

const caption = (tag, text) =>
  page(
    `<div style="position:absolute;left:${win.x}px;right:${W - win.x - win.w}px;top:${win.y + win.h + 34}px;display:flex;align-items:center;gap:22px">
      <span class="mono" style="flex:none;height:48px;padding:0 18px;border-radius:12px;background:${C.text};color:${C.black};font-size:21px;font-weight:600;display:flex;align-items:center;text-transform:uppercase;letter-spacing:.08em">${esc(tag)}</span>
      <span style="font:500 34px/1.25 Geist;color:${C.text}">${esc(text)}</span>
    </div>`,
  );

/** The magnifier: a bordered box with a label, placed over the window; the crop goes inside. */
function zoomLayout(z) {
  // As large as asked (default 2.4×), but never wider than the window; centred, a third down.
  const scale = Math.min(z.scale ?? 2.4, (win.w - 120) / (z.crop[2] * fit));
  const zw = Math.round(z.crop[2] * fit * scale);
  const zh = Math.round(z.crop[3] * fit * scale);
  const x = win.x + Math.round((win.w - zw) / 2);
  const y = win.y + Math.round(win.h * 0.36);
  return { zw, zh, x, y };
}
const zoomFrame = (z) => {
  const { zw, zh, x, y } = zoomLayout(z);
  return page(
    `<div style="position:absolute;left:${x - 8}px;top:${y - 8}px;width:${zw + 16}px;height:${zh + 16}px;border-radius:18px;border:3px solid #fff;box-shadow:0 30px 80px rgba(0,0,0,.55),0 0 0 1px rgba(0,0,0,.4)"></div>
    <div class="mono" style="position:absolute;left:${x - 8}px;top:${y - 62}px;height:44px;padding:0 16px;border-radius:10px;background:#fff;color:${C.black};font-size:20px;font-weight:600;display:flex;align-items:center;letter-spacing:.04em">${esc(z.label)}</div>`,
  );
};

// ---------------------------------------------------------------- segments

const enc = ["-r", String(FPS), "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-an"];
const segs = [];
const chapters = edit.timeline.filter((t) => t.chapter);

function cardSegment(name, html, dur, motion = "push") {
  const img = png(name, html, 2);
  const n = Math.round(dur * FPS);
  // "pull": start close and settle (the intro); "push": a slow drift in.
  const z = motion === "pull" ? `max(1.12-0.12*on/${n}\\,1)` : `1+0.025*on/${n}`;
  const out = path.join(OUT, `seg-${String(segs.length).padStart(2, "0")}.mp4`);
  run("ffmpeg", ["-y", "-v", "error", "-loop", "1", "-framerate", String(FPS), "-t", String(dur), "-i", img, "-vf", `zoompan=z='${z}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=${W}x${H}:fps=${FPS},format=yuv420p`, "-t", String(dur), ...enc, out]);
  segs.push({ file: out, dur });
}

function clipSegment(t) {
  const [from, to] = t.clip;
  const dur = +(to - from).toFixed(3);
  const inputs = ["-loop", "1", "-i", png(`frame`, frame()), "-ss", String(from), "-t", String(dur), "-i", footage];
  const zooms = t.zooms ?? [];
  // Inputs: 0 the frame, 1 the recording, then one PNG per caption / magnifier. The recording
  // feeds the window and every magnifier, so split it once.
  let graph = `[1:v]fps=${FPS},setsar=1,split=${1 + zooms.length}[src0]${zooms.map((_, i) => `[src${i + 1}]`).join("")};color=c=${C.black}:s=${W}x${H}:r=${FPS}:d=${dur}[base];[src0]scale=${win.w}:${win.h}:flags=lanczos[rec];[base][rec]overlay=${win.x}:${win.y}[a];[a][0:v]overlay=0:0:shortest=1[v0]`;
  let last = "v0";
  let k = 2;
  for (const [i, [a, b, text]] of (t.captions ?? []).entries()) {
    inputs.push("-loop", "1", "-i", png(`cap-${segs.length}-${i}`, caption(t.tag, text)));
    graph += `;[${last}][${k}:v]overlay=0:0:enable='between(t,${a},${b})'[v${k}]`;
    last = `v${k}`;
    k++;
  }
  for (const [i, z] of zooms.entries()) {
    const { zw, zh, x, y } = zoomLayout(z);
    const [cx, cy, cw, ch] = z.crop;
    inputs.push("-loop", "1", "-i", png(`zoom-${segs.length}-${i}`, zoomFrame(z)));
    const on = `enable='between(t,${z.at[0]},${z.at[1]})'`;
    graph += `;[src${i + 1}]crop=${cw}:${ch}:${cx}:${cy},scale=${zw}:${zh}:flags=lanczos[z${i}];[${last}][z${i}]overlay=${x}:${y}:${on}[zv${i}];[zv${i}][${k}:v]overlay=0:0:${on}[v${k}]`;
    last = `v${k}`;
    k++;
  }
  const out = path.join(OUT, `seg-${String(segs.length).padStart(2, "0")}.mp4`);
  run("ffmpeg", ["-y", "-v", "error", ...inputs, "-filter_complex", graph, "-map", `[${last}]`, "-t", String(dur), ...enc, out]);
  segs.push({ file: out, dur });
}

for (const t of edit.timeline) {
  if (t.card === "intro") cardSegment("intro", cards.intro(), t.dur ?? 2.6, "pull");
  else if (t.card === "title") cardSegment("title", cards.title(), t.dur ?? 5);
  else if (t.card === "outro") cardSegment("outro", cards.outro(), t.dur ?? 4);
  else if (t.chapter) cardSegment(`chapter-${t.chapter}`, cards.chapter(t, chapters.indexOf(t) + 1, chapters.length), t.dur ?? 3);
  else if (t.clip) clipSegment(t);
  console.log(`segment ${segs.length}: ${t.card ?? (t.chapter ? `chapter ${t.chapter}` : `clip ${t.clip.join("–")}s`)}  ${segs.at(-1).dur}s`);
}

// ---------------------------------------------------------------- join

const final = path.join(OUT, "shipwith-google-oauth-demo.mp4");
const ins = segs.flatMap((s) => ["-i", s.file]);
let graph = "";
let prev = "[0:v]";
let offset = 0;
for (let i = 1; i < segs.length; i++) {
  offset += segs[i - 1].dur - XFADE;
  const outLabel = i === segs.length - 1 ? "[out]" : `[x${i}]`;
  graph += `${prev}[${i}:v]xfade=transition=fade:duration=${XFADE}:offset=${offset.toFixed(3)}${outLabel};`;
  prev = outLabel;
}
// A silent audio track: some players and upload checks expect one.
run("ffmpeg", ["-y", "-v", "error", ...ins, "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-filter_complex", graph.replace(/;$/, ""), "-map", "[out]", "-map", `${segs.length}:a`, "-shortest", ...enc.filter((a) => a !== "-an"), "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", final]);
const total = segs.reduce((s, x) => s + x.dur, 0) - XFADE * (segs.length - 1);
run("ffmpeg", ["-y", "-v", "error", "-i", final, "-vf", `fps=${(16 / total).toFixed(4)},scale=640:-1,tile=4x4:padding=6:color=white`, "-frames:v", "1", path.join(OUT, "contact-sheet.png")]);
console.log(`\n${path.relative(process.cwd(), final)}  ${total.toFixed(1)}s, ${W}×${H}`);
