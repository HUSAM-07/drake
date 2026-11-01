---
name: launch-film
description: Make or revise a shipwith launch film, promo or feature video from a reference film the person likes. Covers breaking the reference down, the beat sheet, deciding what is motion design and what is generated (fal.ai), voice, music and sound, building it in HyperFrames, and QA before delivery. Use when asked for a launch video, product film, promo, ad or "replicate this video".
---

# Launch film

The shipwith films live in `film/`. v1 (`film/src`, Remotion, AI footage) was rejected as stock-looking; v2
(`film/v2/hf`, HyperFrames, motion design) is the reference for how these get made. Read `film/V2-PLAN.md`
for the beat sheet and the decisions behind it.

## The rules that made v2 work

- **Design the film; don't generate it.** Product films that look premium are motion design: type that builds
  on the voice, the real UI doing the work, one gradient world-change into the logo. Generated live action of
  people reads as stock. Use AI only where a camera would be: light, texture, voice, music, sound.
- **Real UI only.** Rebuild the piece a beat uses from the app's own copy and tokens: labels from
  `apps/web/src/components/coding/ShipTab.tsx`, `packages/core/src/coding.ts` (`STAGE_LABELS`),
  `docs/DESIGN.md` (colours, type), and logos from `apps/web/src/components/brand-paths.ts` and
  `apps/web/public/brand/`. Real recordings in the repo root (`agent-board.mp4`, `trace-waterfall.mp4`, …)
  play flat, never tilted. Merging happens on GitHub, so show GitHub's merge box.
- **The voice is the clock.** Record one take of the whole script, transcribe it for word timings, cut it into
  phrases and place each phrase on its cue, so the picture sets the pauses.
- **Ask for the budget before pricing a paid plan**, and enforce it in code (`film/tools/run.mjs` refuses any
  call past `FAL_CAP`). Spend cheap first: stills before video, one test per model before a batch, short voice
  samples for the person to pick (you can't hear them).

## Workflow

1. **Reference.** `FAL_API_KEY=… film/tools/analyze-reference.sh <video> <out>` gives probe, cuts, 1 fps and
   4 fps contact sheets, and a word-timed transcript (~$0.06). Read the 4 fps sheets for how things move.
2. **Beat sheet.** A table: time, voice, picture, plus the motion constants you measured (type face and size,
   entrance, holds, transitions). Map the reference's rhythm to our story beat by beat. Get it approved.
3. **Asset plan with prices.** Per layer: HyperFrames motion (free), Seedream v5 Pro stills
   (`bytedance/seedream/v5/pro/text-to-image`, $0.07; max ~4.6 MP), Seedance 2.0 video
   (`bytedance/seedance-2.0/us/image-to-video`, ~$3.40 per 5 s at 1080p: rarely worth it for motion design),
   ElevenLabs v3 voice (`fal-ai/elevenlabs/tts/eleven-v3`, audio tags like `[warm]`), music
   (`fal-ai/elevenlabs/music`, $0.60/min) and sound effects (`fal-ai/elevenlabs/sound-effects/v2`).
   Price everything with `GET https://api.fal.ai/v1/models/pricing?endpoint_id=…` before spending.
4. **Generate** through the ledger: write a jobs JSON and run
   `FAL_CAP=<budget> python3 -I film/tools/batch.py jobs.json <out>` (needs `npm i @fal-ai/client@1` in
   `film/tools`). Never loop prompts through shell `read`: it drops empty fields.
5. **Voice.** 3–4 one-line samples (two or three ElevenLabs v3 voices and MiniMax Speech 2.8 HD), sent to the
   person. Then the whole script as one take, transcribed, and cut with `film/tools/cut-voice.py`.
6. **Compose in HyperFrames.** Load `/hyperframes` (bundled with the CLI at
   `node_modules/hyperframes/dist/skills/`, or `npx hyperframes skills update`). One sub-composition per
   world, cue times as a `T` object at the top of each scene script, so retiming is one edit. Don't turn on
   `data-motion-blur` (it blanked the text in v2); blur the tweens by hand.
7. **Sound.** Music ducked to ~0.32 under each phrase with a `data-automation` volume lane; each effect placed
   so its peak lands one frame after the picture (`npx hyperframes audio <file> --json` gives the peak).
8. **Check and render.** `npx hyperframes check --json`, then `snapshot --at …` and look at every scene and
   seam. A draft render (`--quality draft`, ~30 s for 50 s), then the master:
   `render --resolution 4k --fps 30 --quality delivery`.
9. **QA the file, not the preview.** A 2 fps contact sheet; `npx hyperframes audio <render> --json`
   (−16 to −14 LUFS, true peak ≤ −1 dB, no clipping); a transcript of the rendered audio compared with the
   script. Say the mix was measured, not heard.

## Gotchas met so far

- The Studio preview writes `data-hf-id` into the files: match markup with patterns, not exact strings.
- `fromTo` renders its from-state at time 0. An element that must stay hidden until later needs a `tl.set`
  for its opacity at the cue.
- `clip-path` clips `box-shadow` too: end a clip morph at a negative inset so the shadow survives.
- GSAP can't tween between different filter function lists: keep the same list (`blur() saturate() brightness()`)
  on both ends.
- The disk is nearly full: 4K ProRes for 50 s is ~4 GB; renders and caches go in `film/v2/hf/renders` and
  `.hyperframes` (gitignored).
