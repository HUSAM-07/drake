// Usage: node run.mjs <endpoint> <input.json> <out.json> [field=path | field[]=path ...]
// Uploads local files, runs the endpoint, saves the result, downloads media next to out.json,
// and keeps a spend ledger that refuses any call that would take the total past CAP.
import { fal } from "@fal-ai/client";
import fs from "node:fs";
import path from "node:path";

// The cap is the budget the person gave, set per round. Spend before this ledger existed goes in FAL_SPENT_BEFORE.
const CAP = Number(process.env.FAL_CAP ?? 5);
const BEFORE = Number(process.env.FAL_SPENT_BEFORE ?? 0);
const LEDGER = process.env.FAL_LEDGER ?? new URL("./ledger.jsonl", import.meta.url).pathname; // append-only, safe for parallel calls
const spent = () => BEFORE + (fs.existsSync(LEDGER) ? fs.readFileSync(LEDGER, "utf8").trim().split("\n").filter(Boolean).reduce((t, l) => t + JSON.parse(l).cost, 0) : 0);
const PRICE = {
  "fal-ai/nano-banana-pro": () => 0.15,
  "fal-ai/nano-banana-pro/edit": () => 0.15,
  "kling/v4/image-to-video": (i) => 0.157 * (i.duration ?? 5),
  "fal-ai/kling-video/v2.5-turbo/pro/image-to-video": (i) => 0.07 * Number(i.duration ?? 5),
  "fal-ai/elevenlabs/tts/multilingual-v2": (i) => 0.1 * (i.text.length / 1000),
  "fal-ai/elevenlabs/music": (i) => 0.6 * ((i.music_length_ms ?? 60000) / 60000),
  "fal-ai/elevenlabs/speech-to-text": () => 0.06,
  "fal-ai/elevenlabs/tts/eleven-v3": (i) => 0.1 * (i.text.length / 1000),
  "fal-ai/minimax/speech-2.8-hd": (i) => 0.1 * (i.prompt.length / 1000),
  "fal-ai/elevenlabs/sound-effects/v2": (i) => 0.002 * 20 * (i.duration_seconds ?? 5) / 5 + 0.01,
  "bytedance/seedream/v5/pro/text-to-image": (i) => 0.0675 * (i.num_images ?? 1),
  "bytedance/seedream/v5/pro/edit": (i) => 0.0675 * (i.num_images ?? 1),
  // tokens = w*h*fps*seconds/1024 at /bin/zsh.014 per 1k; 1080p 16:9 at 24 fps
  "bytedance/seedance-2.0/us/image-to-video": (i) => (({ "480p": 854 * 480, "720p": 1280 * 720, "1080p": 1920 * 1080, "4k": 3840 * 2160 })[i.resolution ?? "720p"] * 24 * Number(i.duration ?? 5)) / 1024 / 1000 * 0.014,
};

fal.config({ credentials: process.env.FAL_API_KEY });
const [endpoint, inputPath, outPath, ...files] = process.argv.slice(2);
const input = JSON.parse(fs.readFileSync(inputPath, "utf8"));
const cost = PRICE[endpoint]?.(input);
if (cost == null) throw new Error(`no price for ${endpoint}`);
if (spent() + cost > CAP) {
  console.error(`REFUSED ${endpoint}: $${cost.toFixed(2)} would take spend to $${(spent() + cost).toFixed(2)} (cap $${CAP})`);
  process.exit(2);
}
for (const spec of files) {
  const [field, file] = spec.split("=");
  const url = await fal.storage.upload(new File([fs.readFileSync(file)], path.basename(file)));
  if (field.endsWith("[]")) (input[field.slice(0, -2)] ??= []).push(url);
  else input[field] = url;
}
const res = await fal.subscribe(endpoint, { input, logs: false });
fs.appendFileSync(LEDGER, JSON.stringify({ endpoint, out: path.basename(outPath), cost: +cost.toFixed(4), at: new Date().toISOString() }) + "\n");
fs.writeFileSync(outPath, JSON.stringify(res.data, null, 2));

const media = res.data.images?.[0]?.url ?? res.data.video?.url ?? res.data.audio?.url;
if (media) {
  const ext = path.extname(new URL(media).pathname) || ".bin";
  const dest = outPath.replace(/\.json$/, ext);
  fs.writeFileSync(dest, Buffer.from(await (await fetch(media)).arrayBuffer()));
  console.log(dest, `$${cost.toFixed(2)}`, `total $${spent().toFixed(2)}`);
} else console.log(outPath, `$${cost.toFixed(2)}`, `total $${spent().toFixed(2)}`);
