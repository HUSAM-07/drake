# Launch film v2: plan

## Why v1 didn't land

The new reference (`ref-launch-vid.mp4`, Linearity, 58 s) has no live action at all. It is pure motion
design: words build one at a time on the voice, real product UI floats on white and *does the work*, a warm
gradient carries the cut into the logo, and cards cascade in 3D. v1 leaned on AI footage of people plus
overlays, which reads as stock. The fix is to stop generating the film and **design** it. AI is used only
where a camera would be: light, texture and the voice.

## The reference, beat by beat

| Time | Voice | On screen |
| --- | --- | --- |
| 0–5 | (music) | Black. "Graphic" → "AI tools", the vendor glyphs (✦ ∅ ⊛) slide in between the words. Orange glow sweeps up |
| 5–9 | "Current AI tools like ChatGPT hand you flat images." | A prompt pill types "Make an ad creative", heats to orange. A card arrives between "Hand" … "you", "flat" … "images" |
| 9–12 | "Your team needs something they can edit." | "your team" over the card, a cursor tries it, it greys and locks: "can't edit" |
| 13–17 | "Meet Linearity, your AI visual production platform." | A blurred orange gradient fills the frame, "Meet" blurs in, the logo resolves |
| 17–33 | "Turn one prompt into a full campaign where you can edit text, change colors, move layouts." | White. "One … prompt" with the pill between the words, which opens into the composer and becomes the design. Each verb is acted out on the real UI: text box edited, colour picker swaps, layout drags |
| 33–42 | "Every element on brand and still editable." | Letters of "element" swap colour, "brand" with the brand swatch dropping into the word, the type specimen |
| 42–49 | "Create one campaign for every channel like ads, stories, banners" | Queue of generations, then tilted cards cascade past "Ads", "Stories", "Banners" |
| 49–54 | "made in minutes instead of weeks." | "Made in minutes" on white → a gradient wipe to black → "instead of weeks" |
| 54–58 | "Try today." | "try linearity.io today" on black, the logo |

Constants to copy: one grotesk (Hanken Grotesk 500, −0.03em) for every word; words blur in (8 px → 0,
~0.35 s, power3.out); nothing bounces; every scene enters through something still on screen; voice is sparse,
and the UI demo fills the gaps (the longest silence is 4.5 s).

## The script as built (50.5 s; voice ElevenLabs v3 "Jessica" (chosen), one take cut into phrases)

| Film time | Voice | On screen |
| --- | --- | --- |
| 0–4.6 | (music) | Night. "AI coding / tools", the Claude, OpenAI and Gemini marks slide in; the dawn arc rises |
| 4.8 | "Today's AI coding tools hand you code in a chat." | A chat card with a code block; "hand you" … "code in a chat" either side |
| 8.6 | "Your team needs something it can ship." | "your team"; the cursor drags the card at `main`, which refuses it: lock, "can't ship it" |
| 11.6–16.6 | "Meet shipwith." | The blue/flare plate floods up; "Meet" steps up as the lockup lands; "Spec → PR → shipped"; a sheet of paper opens into the white world |
| 16.6 | "Describe a change." | "Describe [composer] a change": the real placeholder, then "Add yearly billing to the pricing page" typed and sent |
| 19.8 | "Your coding agent writes the spec, you approve it," | The composer morphs into the spec for review (SPEC.md, the stepper); the cursor presses **Approve spec** |
| 23.9 | "it opens a pull request, you merge, and it ships." | The spec shrinks into its card on the Ship board: Implementing → PR review · you (#128) → GitHub's merge box → Deployed with its preview link; punch in |
| 29.5 | "Bring Claude Code or Codex, on your own plan." | Whip to "Bring [Claude Code] or [Codex] / on your own plan." |
| 33.2 | "Run it on your machine, or in the cloud," | Two cards: the runner on a MacBook (`npx shipwith@latest runner`), the cloud Computer running tests |
| 35.9 | "with your whole team in the loop." | "with your whole team", people and agents, the real Delegate board recording |
| 40.4 | "Shipped in hours, not sprints." | "Shipped in hours," on white; the dawn arc sweeps up carrying the night; "not sprints." |
| 45.0 | "Try shipwith today." | The pennant drops, the hull and name wipe in, "try … today", `app.shipwith.si` |

## What makes each layer, and why

| Layer | Made with | Why |
| --- | --- | --- |
| Type, UI, cards, transitions | **HyperFrames** (HTML + GSAP, rendered frame by frame in Chrome) at 3840×2160 | Vector, so it's crisp at 4K; the UI is rebuilt from the app's own tokens; deterministic renders |
| Light plates (glow, flare, gradient wipes) | **Seedream v5 Pro** stills at 4K, animated in HyperFrames | Real optical softness that CSS gradients don't have; $0.07 each |
| One optional moving light plate for the logo reveal | **Seedance 2.0** image-to-video, 1080p, 4–5 s | Only if the stills look static. It costs $2.70–3.40 per clip, so at most one |
| Voice | **ElevenLabs v3** through fal (audio tags for pace and warmth), with MiniMax Speech 2.8 HD as the alternative | Best realism available; same fal key; $0.10 per 1k characters |
| Music | ElevenLabs Music through fal, cut to the beats | One track, two takes |
| Sound design | ElevenLabs sound effects through fal: soft whooshes on transitions, UI ticks and clicks, the merge "thunk" | The reference's polish is half sound |
| Gemini through Chrome | Not needed | Seedream is cheaper to script and repeatable; Gemini is the fallback if a plate won't come right |

No live-action people. No AI-drawn UI.

## Output

- 3840×2160, 30 fps, H.264 high-bitrate master + a ProRes 422 HQ mezzanine for editing, plus a 1080p web copy
  (< 30 MB). Loudness −14 LUFS for web, true peak −1 dB.
- QA gates before showing you anything: `hyperframes check` (layout, motion, contrast), a 4 fps frame sheet
  compared side by side with the reference, a transcript of the rendered audio to confirm every line, and a
  loudness report.

## The workflow, as a skill

`.claude/skills/launch-film/`: a repo skill so the next film (or a v3) runs the same way:

1. **Reference**: `analyze-reference.sh <video>` gives duration, cut list, 1 fps and 4 fps sheets, and a
   word-timed transcript (fal STT).
2. **Beat sheet**: a table like the one above: time, voice, picture, motion constants.
3. **Asset plan**: per layer, motion vs fal model, with the price before anything is spent.
4. **Generate**: `fal/batch.py` jobs through the spend ledger (`run.mjs` refuses past the cap).
5. **Compose**: a HyperFrames project, with scenes as sub-compositions and timing from the voice's word
   timestamps.
6. **Check and render**: lint, check, a 1080p proof, review, then the 4K master.
7. **QA**: frame sheets vs the reference, an audio transcript, loudness.

## Budget

| Item | Cost |
| --- | --- |
| Seedream v5 Pro light plates, ~6 | ~$0.40 |
| Voice: 3 short samples for you to choose, then the full read, 2 takes | ~$0.30 |
| Music, 2 takes × 1 min | ~$1.20 |
| Sound effects, ~12 | ~$0.30 |
| Seedance 2.0, one plate (optional) | ≤ $3.40 |
| **Total** | **~$2.20, or ~$5.60 with Seedance** |

The fal ledger shows $10.26 spent of the original $20 before v2; v2 was capped at $7 and spent **$1.81**
(4 voice samples, 2 full takes, 4 Seedream plates, 2 music takes, 9 sound effects, 4 transcriptions). No
Seedance clip was needed.
