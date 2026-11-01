# shipwith launch film

**v2 (current):** a motion-design film in HyperFrames, `film/v2/hf`, planned in [V2-PLAN.md](V2-PLAN.md). The
workflow is the repo skill `.claude/skills/launch-film/`. Preview with `cd film/v2/hf && npm run dev`; render the
master with `npx hyperframes@0.8.226 render --resolution 4k --fps 30 --quality delivery`. Generation scripts
(fal, spend ledger, reference analysis, voice cutting) are in `film/tools/`.

**v1 (below):** the Remotion film with AI footage, kept for reference.

"Night Shift", ~88 s. Story, script and shot list: [STORY.md](STORY.md).

```
film/
  src/            Remotion edit: NightShift.tsx (the cut), parts.tsx (type, footage, screen look), inserts.tsx (UI scenes, end card)
  src/words.json  word timings for every voice line (from transcribing them), used to land the kinetic words
  gen/            fal scripts and every prompt that made the footage, voices and music
  storyboard/     the keyframes (gitignored except the look test)
  public/gen/     generated shots, voices, music (gitignored; regenerate or copy in)
  public/ui/      the product recordings from the repo root (gitignored)
```

## Render

The media isn't in git (about 200 MB). `public/ui/` is the product recordings scaled to 1920 wide, because the
4K originals crash the render:

```bash
for f in agent-board trace-waterfall database-migration; do
  ffmpeg -i ../$f.mp4 -vf "scale='min(1920,iw)':-2,fps=24" -c:v libx264 -crf 17 -pix_fmt yuv420p -an public/ui/$f.mp4
done
```

Render at `--concurrency=2` on a 16 GB machine; four pages at 1080p run Chrome out of memory.

```bash
npm install
npm run studio        # scrub the cut in the browser
npm run render        # out/shipwith-night-shift.mp4, 1080p
npx remotion render src/index.ts NightShift out/shipwith-night-shift-4k.mp4 --scale=2 --codec h264 --crf 14
```

## Regenerating media

Needs `FAL_API_KEY` (from the repo's `.env`). `gen/run.mjs` keeps a spend ledger and refuses any call that
would take the total past its cap, so set `CAP` before a new round.

```bash
cd film/gen && npm i @fal-ai/client@1
set -a; source ../../.env; set +a
python3 -I batch.py jobs/vid-jobs-main.json ../public/gen
```

What it cost the first time: $10.20 for 12 keyframes, 12 shots, 15 voice lines and the music
(nano-banana-pro, Kling v4 for people, Kling 2.5 Turbo for places, ElevenLabs through fal).
