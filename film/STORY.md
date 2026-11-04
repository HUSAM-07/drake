# shipwith launch film: "Night Shift"

88 seconds, 1920×1080 (4K master by rendering at `--scale=2`), 24 fps. Times below are the plan; the cut in `src/NightShift.tsx` is the source of truth.

## What we took from the two references

| | Grok Bot (`launch-video-inspo.mp4`) | Aave (`launch-film.mp4`) |
| --- | --- | --- |
| Voice | Real users, testimonial lines | One founder, a manifesto |
| Structure | "We hired 2,290 new teammates", then one bot per person | "Savings has failed" → the problem list → "the big change" → the product → "welcome to the future" |
| Look | Warm practicals, teal shadows, shallow focus, screens tilted and half out of focus | Daylight city, speed-ramp streaks between scenes, archival cut-ins |
| Type | Small lower thirds: `Fiona's Bot: ● Yodo` / *Triages thousands of emails per day* | Huge condensed white words slammed over footage, one phrase per cut |
| End | White card, logo | Logo, a self-aware joke about the name |

Our film is the Aave **spine** (founder manifesto, problem → big change → product) with the Grok Bot
**middle** (teammates and their agents, with lower thirds), told through our own brand story from
`docs/DESIGN.md`: **a night shift ending at dawn.** Agents work through the night, the blue rises, and
the orange flare breaks when one needs you.

## The one idea

> Software is moving from writing code to writing specs. shipwith is the harness that turns a spec
> into a merged PR, and keeps it alive afterwards.

Everything else (any model, its own computer, teammates and agents together, Mac or cloud) is proof.

## Voices

- **FOUNDER**: narrator. Calm, low, certain. Carries the manifesto.
- **NOOR**: an engineer on the team. Dry, matter-of-fact.
- **THEO**: a teammate. Warm, a little amused.

All three are ElevenLabs voices through fal (no separate ElevenLabs key needed). The founder line can
be your own voice instead: record the script on your phone and it drops in.

## Script and shots

`WORD` = a full-screen kinetic word (Aave style). `L3` = lower third (Grok Bot style).
`INSERT` = a real shipwith screen recording, tilted with shallow focus, graded to match.

### Act 1: the problem (night)

| # | Time | Picture | Sound / type |
| --- | --- | --- | --- |
| 1 | 0:00 | Black. A cursor blinks in an empty spec. | FOUNDER: *"Software used to be written one line at a time."* |
| 2 | 0:05 | 2 AM. An engineer alone in a loft, lit by a laptop, city out of focus. Slow push. | FOUNDER: *"Then the models got good."* `WORD` FOUR MODELS. |
| 3 | 0:09 | Macro: hands on keys, tabs flicking in the reflection, cold coffee. | FOUNDER: *"Now there's a model in every tab, and a chat for every task…"* `WORD` TWELVE TABS. `WORD` ZERO CONTEXT. |
| 4 | 0:13 | The engineer rubs their eyes. A blurred "Waiting for approval…" on screen. | FOUNDER: *"…and you're the one copy-pasting between them."* `WORD` BABYSITTING. |
| 5 | 0:17 | Aerial: San Francisco at night, drone push over the lights. | FOUNDER: *"The code got cheap. Everything around it didn't."* |
| 6 | 0:21 | Speed-ramp light streaks (Aave's transition) into black. | FOUNDER: *"Software is moving from writing code to writing specs. Good specs make good code. So we built the harness that makes it."* `WORD` THE SPEC IS THE SOURCE CODE. |

### Act 2: the team (late night)

| # | Time | Picture | Sound / type |
| --- | --- | --- | --- |
| 7 | 0:27 | Empty office at night. Every monitor still on, glowing blue. Slow dolly. | Title (Grok Bot style): *We hired four new teammates last night.* |
| 8 | 0:31 | Noor types at a laptop, then shuts it. `INSERT` spec → plan → "PR #128 opened". | NOOR: *"I write down what I want before I leave. The pull request is waiting when I'm back."* `L3` Noor's agent: ● Coder / *GPT-6 Sol · Turns a spec into a pull request* |
| 9 | 0:39 | Theo leans back, watching a screen. `INSERT` the agent board: Researcher on Opus 5.5, Writer on Sonnet 5.5, Coder on GPT-6 Sol, Ops on Gemini 3.8 Flash. | FOUNDER: *"Bring any model, from any provider. Your keys, your subscriptions. One harness."* `L3` Theo's agent: ● Researcher / *Opus 5.5 · Reads the codebase before it writes a line* |
| 10 | 0:46 | A laptop lid closes → a server rack in the dark, rows of blue LEDs. `INSERT` the database migration running on the agent's computer. | FOUNDER: *"Every agent gets its own computer in the cloud. Close your laptop. The work keeps going."* `WORD` ITS OWN COMPUTER. `L3` ● Ops / *Gemini 3.8 Flash · Works on its own computer, in the cloud* |
| 11 | 0:54 | Two teammates at one desk, one laughing, pointing at the screen. `INSERT` the trace waterfall: several agents on one task. | THEO: *"It's weird at first. Then it's just the team. People and agents in the same thread, arguing about the same PR."* `L3` The team's agent: ● Reviewer / *Sonnet 5.5 · Reviews every PR before you do* |

### Act 3: dawn

| # | Time | Picture | Sound / type |
| --- | --- | --- | --- |
| 12 | 1:02 | Dawn through the office window: navy sky, the blue rising, a thin orange line on the horizon. A silhouette with coffee. A phone on the desk lights up orange. | FOUNDER: *"And when one needs you, it asks."* Phone: *Needs you · Approve merge* (the flare, the only orange in the film) |
| 13 | 1:08 | A thumb taps Merge. `INSERT` Merged ✓, then "Watching main · 3 checks passing". | FOUNDER: *"Merge it, and it keeps it running. The tests, the upgrades, the bug report at three in the morning."* |
| 14 | 1:13 | Quick cuts: a MacBook on a desk / the rack in the cloud / Noor walking in at sunrise. | FOUNDER: *"On your Mac, or in the cloud. Write the spec. Wake up to the PR."* `WORD` ON YOUR MAC. `WORD` OR IN THE CLOUD. `WORD` WRITE THE SPEC. `WORD` WAKE UP TO THE PR. |
| 15 | 1:20 | End card: night sky rising to brand blue, the flare breaks under it, the shipwith mark and wordmark. `app.shipwith.si` | Music resolves. |
| 16 | 1:26 | Hold on the card. | THEO (off): *"Ship… with. Oh. Shipwith. Okay, I get it."* A small laugh. |

## How it gets made

1. **Keyframes**: fal `nano-banana-pro` stills, one per shot, with character sheets for Noor and Theo
   so they stay the same person across shots. Look test: `storyboard/look-test.jpg`.
2. **Motion**: fal `kling/v4/image-to-video`, 5 s per shot from each keyframe.
3. **Product inserts**: the real recordings in the repo root (`agent-board.mp4`,
   `trace-waterfall.mp4`, `database-migration.mp4`, `context-map-component.mp4`) and
   `docs/screenshots/`, never AI-drawn UI (it garbles text).
4. **Voice and music**: fal `elevenlabs/tts/multilingual-v2` for the three voices, fal
   `elevenlabs/music` for an upbeat, warm bed in the Grok Bot register.
5. **Edit**: a Remotion project in `film/` composes everything: grade, grain, tilted inserts,
   kinetic words, lower thirds, the end card from `apps/web/src/components/logo-paths.ts`.

## Budget (fal, capped under $20)

| Item | Count | Cost |
| --- | --- | --- |
| Reference transcripts + look test | 2 + 4 | $0.65 |
| Keyframes (nano-banana-pro, $0.15) | 12, plus 4 lost to a prompt bug | $2.25 |
| People shots (Kling v4, $0.157/s) | 6 shots, 4–5 s | $4.40 |
| Place shots (Kling 2.5 Turbo, $0.35 per 5 s) | 6 | $2.10 |
| Voices (ElevenLabs, $0.10 / 1k chars) | 15 lines, 943 chars | $0.10 |
| Music (ElevenLabs, $0.60/min) | 1 take, 95 s | $0.95 |
| Word timings (ElevenLabs speech-to-text) | 1 | $0.06 |
| **Total** (from the spend ledger) | | **$10.20** |

Cut from the plan to stay in budget: shots 1 (cursor), 6 (streaks), 12b (the phone) and 15 (the card) are
built in the edit instead of generated. Places use Kling 2.5 Turbo, at less than half Kling v4's price.

## Open questions

- **Kinetic type font.** Aave's words are a heavy condensed grotesk. PP Frama is licensed for web and
  logo only, and video usually needs the desktop licence. Default: **Archivo ExtraCondensed Black**
  (SIL OFL) for the big words, Hanken Grotesk for lower thirds, Fragment Mono for UI.
- **Founder voice.** Stock ElevenLabs voice (default) or your own recording.
