# shipwith design system: monochrome Liquid Glass

shipwith has two faces with one shared set of tokens:

- **The marketing site** speaks the **Vercel Ship** language: pure black, Geist
  type, a hairline grid with crosshair markers, mono eyebrows, and white pill
  buttons.
- **The app** is built like an **Apple** app: a floating Liquid Glass navigation
  layer, capsules, concentric corner radii and iOS controls. It's monochrome,
  though: **white is the accent and black is the canvas**. Its glass is **50%
  opaque**, so it reads as a milky, solid material rather than a window.

All tokens live in [`apps/web/src/index.css`](../apps/web/src/index.css). The
primitives are in [`components/ui.tsx`](../apps/web/src/components/ui.tsx), and
the motion lives in [`lib/liquid.ts`](../apps/web/src/lib/liquid.ts).

> **About the reference.** `vercel.com` is blocked by this build environment's
> network policy, so the Ship page couldn't be opened or measured directly. The
> landing page is rebuilt from Vercel's own Geist system: the real Geist Sans,
> Mono and Pixel fonts from the `geist` npm package, and the Geist dark grey
> scale. It also draws on published write-ups of the Ship and vercel.com design.
> To make it pixel-exact, allow `vercel.com` in the environment's network
> settings and compare the two side by side.

## 1. Type

| Family | Use |
| --- | --- |
| **Geist Sans** (variable, 100–900) | All UI and display text. Display sizes are 600 weight with tight tracking: −0.06em at the hero, −0.045em on section heads. Body text is 15–17px at −0.006em. |
| **Geist Mono** | Eyebrows (12px, uppercase, +0.04em), times, tags, code, the terminal quip and the install pill. |
| **Geist Pixel** (Square) | Character moments: the hero's *always‑on*, the stat numerals (`24/7`, `0`, `4`, `10m`) and the step numbers. |

The fonts are vendored in `apps/web/src/assets/fonts/` under the SIL Open Font
License (`OFL.txt`). There are no external font requests.

## 2. Colour

There's one grey ramp (Geist's), and white or black is the accent depending on
the theme. **Dark is the default.** Light is an explicit choice from the toggle,
and it inverts the ramp.

| Token | Dark | Light | Role |
| --- | --- | --- | --- |
| `--bg` | `#000000` | `#ffffff` | Canvas |
| `--bg-2` / `--surface` | `#0a0a0a` | `#fafafa` / `#fff` | Cards, code wells |
| `--g-100 … --g-1000` | `#0a0a0a` → `#ededed` | `#fff` → `#171717` | Geist grey scale |
| `--line` / `--line-2` | white 10% / 16% | black 8% / 14% | Hairlines and the grid |
| `--text` / `--text-2` / `--muted` / `--faint` | `#ededed` / `#c9c9c9` / `#a1a1a1` / `#6b6b6b` | `#171717` / `#3d3d3d` / `#666` / `#a8a8a8` | Labels |
| `--accent` / `--on-accent` | `#fff` / `#000` | `#000` / `#fff` | Primary buttons, my bubbles, selection, badges |
| `--err` | `#ff6166` | `#da2f35` | The only hue left, and only for errors and destructive actions |

Status is shown with shape rather than colour:

- **Working:** a pulsing solid dot.
- **Needs you:** a hollow ring, plus a pulsing white badge.
- **Error:** red.

Bot avatars are graphite squircles with greyscale emoji. Tool chips, wake chips
and suggestion icons are white discs with black glyphs.

## 3. Liquid Glass (app)

| Property | Value |
| --- | --- |
| Opacity | `--glass-alpha: 0.5` (one token) |
| Blur | 36px (`.glass`), 48px (`.glass-strong`: sheets, panel, palette) |
| Rim | 1px masked ring: always lit along the top, and flares where the pointer is |
| Glare | Soft radial light pooling inside the material, following the pointer |
| Lensing | Chromium: the SVG `feDisplacementMap` inside `backdrop-filter` bends the rim (`.lens`) |
| What it refracts | A faint 48px hairline grid and two slow white glows (`.wallpaper`). On the sign-in page, drifting solid shapes. |

These rules come from the WWDC25 guidance, and some were confirmed while building:

- **Glass goes in the navigation layer only.** That means the sidebar, toolbar
  capsules, composer, sheets, inspector, palette and toasts. Content stays flat.
- **No filtered ancestors.** A parent with `filter`, `opacity < 1`, `mask` or
  its own `backdrop-filter` becomes a *backdrop root*, and the glass inside it
  stops blurring the page. For that reason, modal overlays only dim, never blur,
  and every materialize animation clears `filter` when it ends
  (`transitionEnd: { filter: "none" }`).
- **Avoid glass on glass.** Floating banners are placed over empty areas.
- **Screenshots need GPU rasterization.** Headless Chromium's software path
  barely blurs `backdrop-filter`, so `scripts/screenshots.mjs` launches with
  SwiftShader GPU rasterization to show the real material.
- **Reduce Transparency and Reduce Motion are respected.** The first swaps glass
  for solid `--g-200`; the second stops the drift, shimmer, glyph shimmer and
  springs.

Radii follow Apple's concentric rule: panels are 34px (`--radius-2xl`), inner rows
14px, and every control is a capsule. Avatars use `corner-shape: squircle` where
the browser supports it.

## 4. Motion: the Liquid Glass animations, and where they come from

| Behaviour | Where it shows up | Source |
| --- | --- | --- |
| **Interactive illumination**: the glass lights up where you point | Every `.glass` / `.btn-glass` (`installSpecular()`, plus registered `@property --mx/--my/--lit` so the light glides) | Apple, WWDC25 *Meet Liquid Glass* |
| **Magnetic elasticity**: inside a 120px zone a control drifts toward the pointer and stretches along that axis | `LiquidButton` (`useElastic()`): nav CTAs, send, stop, panel toggle, new-bot | `liquid-glass-react` (MIT) elasticity model, reimplemented with Motion springs |
| **Jelly press**: squash to 110% × 88% on press, then rebound with overshoot | Every `LiquidButton` | iOS 26 buttons and tab bar |
| **Morphing selection**: one drop of glass flows between options and overshoots slightly | Sidebar rows (`layoutId="sidebar-selection"`), segmented control, ⌘K results | `GlassEffectContainer` / `glassEffectID` morphing |
| **Materialize**: glass coalesces out of blur (scale 0.9, blur 14px, then sharp) instead of fading | Sheets, ⌘K, Stop button, inspector panel (grows from the right edge) | WWDC25 materialization |
| **Dynamic Island toasts**: a dot that morphs into a pill | `Toasts` | iOS Dynamic Island |
| **Shimmer**: a light streak crosses the primary CTA every 3.2s | Landing CTAs | RareUI glass shimmer button |
| **Liquid switch**: the knob stretches on press and inverts when on | `Toggle` | iOS switch |

Springs are deliberately a little underdamped (`morphSpring: 380/24`), so shapes
settle like a liquid rather than snapping into place.

## 5. Marketing site (Vercel Ship language)

- **Frame:** a 1200px column with hairline side guides. Sections are separated by
  1px rules, and crosshair `+` markers sit at the intersections. Cell grids use
  the 1px-gap technique (`.cells`).
- **Nav:** sticky, 64px, translucent black with a bottom hairline. A `26` tag sits
  next to the wordmark, links are muted grey, and the actions are *Log In*
  (outline pill) and *Sign Up* (white pill).
- **Hero:** a mono status chip (`shipwith --status always on`), and the headline
  *Meet shipwith, the always‑on agent.* with *always‑on* in Geist Pixel. Below it are
  the cheeky line, a white pill CTA ("Start shipping") and the mono install pill. On
  the right, the ASCII ship panel (monochrome) and the terminal quip.
- **Sections, in order:**
  1. Stats (Pixel numerals)
  2. **The schedule**: a Ship-agenda-style timeline of a bot's Tuesday, with
     times, sessions and mono tags
  3. How it works (01–04)
  4. The app (a monochrome glass product shot, with floating notification
     banners)
  5. Features bento
  6. Surfaces
  7. Architecture
  8. Wakes
  9. CTA
  10. Footer, with an "All bots always on" status, links and the appearance
      toggle
- **Hover states:** cells lift to `--g-100`, tags invert to white, and surface
  icons invert.

## 6. Character

- **Name:** always lowercase, *shipwith*: in the wordmark, headings and copy, matching
  the domain (app.shipwith.si) and the CLI command.
- **Mark:** a lowercase "s" drawn as a single round-capped stroke on the white
  squircle (`Logo` in `components/ui.tsx`, `public/favicon.svg`).
- **ASCII ship hero** (`<ShipHero />` in `components/AsciiArt.tsx`). A sailboat
  under way, rendered in ASCII by `scripts/ascii-art.mjs` from original vector art
  (`scripts/art/ship.svg`, 96 columns, depth shading), with a mono footer strip:
  *shipwith · always on* and *ships while you sleep*.
  - The glyphs shimmer along the shading ramp and scan in on load.
  - To redraw it, edit the SVG (grey level sets glyph density) and re-run the
    generator. It needs Playwright, or `playwright-core` plus a local Chrome, as
    its header explains.
- **Copy:** "It works nights, skips lunch, and only bugs you when it actually
  matters. Your coffee machine could never." and `uptime → 24/7 · 0 naps ·
  ships while you sleep`.
- **Pixel type:** Geist Pixel for the "machine" voice: *always‑on*, uptime
  numerals and step numbers.

## 7. Every screen size, and the installed app

Phones (375px) up to wide desktops share one layout, which adapts at Tailwind's
breakpoints:

| Width | Sidebar | Bot panel | Page chrome |
|---|---|---|---|
| < 768 (`md`) | Drawer behind the glass menu button, `inert` while closed | Overlay with a scrim | Icon-only header actions, 28px titles, dialogs as bottom sheets |
| 768–1279 | Docked, 272px (312px from `lg`) | Overlay with a scrim | Labelled actions, centred dialogs |
| ≥ 1280 (`xl`) | Docked, 312px | Docked, 380px | |

- **Shrink, don't overflow.** `<main>` gives every page `min-width: 0`
  (`*:min-w-0`), so long, `truncate`d text can't push a page wider than the screen.
- **Size components by their container** when the container's width varies with
  the sidebar: the Delegate board goes two-column with `@container` / `@2xl:`,
  not a viewport breakpoint.
- **Wide data scrolls sideways, inside its card:** the trace waterfall keeps a
  600px minimum (720px from `sm`) and its own `overflow-x-auto`; its metrics
  wrap to two rows of three instead.
- **Safe areas.** `index.html` uses `viewport-fit=cover`. The app shell pads
  itself with the `safe-area` utility; anything `fixed` adds
  `env(safe-area-inset-*)` itself (drawer, menu button, bot panel, sheet bottoms).
- **Touch.** Inputs are 16px on coarse pointers (iOS zooms anything smaller).
  Controls that appear on hover are always visible on touch (`pointer-coarse:`).
  Delegate cards lift with a long press, so a swipe still scrolls.
- **Installable (PWA).** `public/manifest.webmanifest` (start URL `/app`,
  standalone, black theme), icons from `scripts/brand-assets.mjs` (the mark sits
  inside the maskable safe zone), and `apps/web/sw.js`, which the build emits
  as `/sw.js` with the precache list filled in (`serviceWorker()` in
  `vite.config.ts`). Pages are network-first with the cached shell as a 3-second
  fallback, `/assets/*` is cache-first, and `/api`, `/hooks`, `/internal` and
  `/f` never touch the worker. The Worker serves `/assets/*` as `immutable`.
- **Loading.** Routes are lazy chunks (`main.tsx`). React Aria (`components/aria.tsx`)
  and `marked` (`components/Markdown.tsx`) live outside `ui.tsx`, so the landing
  and sign-in pages don't download them. Keep heavy dependencies out of `ui.tsx`.

## 8. Widgets in the chat

The Trace Waterfall and the Context Map also live **inside conversations**, as widgets. Their full pages are still there, one click away (**Full view**).

| Moment | How it appears |
|---|---|
| You ask ("where did the time go?", "what's in your memory?") | The agent calls `show_widget`, and the widget renders under its reply. |
| `/trace`, `/context` in the composer | Posted at once, with no model call. They share the card that "@" mentions use. |
| Compaction | A note with the tokens before → after, and the Context Map at that moment. |
| Every finished reply | A quiet receipt ("4.2s · $0.018 · 3 steps") that opens the trace inline. Failed runs open it already expanded. |

Rules:
- **One catalog** (`packages/core/src/widgets.ts`) drives the tool description, the validator and the renderer (`apps/web/src/components/widgets/`). Bad calls return a diagnostic listing the valid widgets.
- **The model names a widget and an id; the server resolves the data.** A trace is fetched live by run id. A context map stores a snapshot, which the Then/Now toggle compares with the current one.
- **The person sees widget notes, the model doesn't.** They're `system_note` entries with widget `data`, and they're skipped when building the model's context and the Context Map.
- **Follow-up questions are buttons**, only on a click, once per widget, at most 500 characters.
- **To add a widget:** add it to the catalog, then to `REGISTRY`.

## Sources

- Vercel Geist font (Sans, Mono, Pixel): npm `geist@1.8.1`; *Introducing Geist Pixel*: <https://vercel.com/blog/introducing-geist-pixel>
- Vercel Ship 26: <https://vercel.com/ship> (not reachable from this environment); recap: <https://vercel.com/blog/vercel-ship-2026-recap>
- Vercel blueprint-grid aesthetic: <https://www.setproduct.com/blog/complete-guide-to-blueprint-grid-design>
- Apple WWDC25, *Meet Liquid Glass*: <https://developer.apple.com/videos/play/wwdc2025/219/>
- Apple WWDC25, *Get to know the new design system* (concentricity, capsules): <https://developer.apple.com/videos/play/wwdc2025/356/>
- SwiftUI glass morphing (`GlassEffectContainer`, `glassEffectID`, `interactive()`): <https://github.com/conorluddy/LiquidGlassReference>
- liquid-glass-react (elasticity, MIT): npm `liquid-glass-react@1.1.1`, <https://github.com/rdev/liquid-glass-react>
- Web Liquid Glass implementations surveyed: liquidGL, @samasante/liquid-glass, liquid-glass-web-react
- RareUI glass shimmer button: <https://github.com/Codewithswappy/RareUI>
- Apple HIG, Typography: <https://developers.apple.com/design/human-interface-guidelines/foundations/typography/>
