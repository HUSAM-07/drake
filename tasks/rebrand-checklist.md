# Rebrand checklist: new mark, wordmark and PP Lettra Mono

The rollout list for the new logo and accent face. Nothing changes until a mark, palette and
lockup are chosen on the review page (`design/logo-review/index.html`, local only).

**Chosen (2026-10-26):**
- Mark: Sail, in the Night palette (logo and app icons only; the UI accent stays orange).
- Lockup: horizontal.
- PP Lettra Mono for the wordmark, every heading and the accent words.

Ticked items are done on the `rebrand-sail` branch. Unticked ones are still open: the theme
colours and the manifest's colours stay as they are, because the palette is logo-only.

## 0. Decide
- [x] Mark (Cargo, Sail, Steps, Prompt or Monogram)
- [x] Palette (Ink is today's ink, paper and orange; Forest; Night)
- [x] Lockups: the default horizontal one, plus which others to keep (two lines, weight contrast, stacked, wordmark only)
- [x] PP Lettra Mono's role:
  - accent face only (the hero's italic word, the closing line, /brand), or
  - also the wordmark and headings (`--font-display`)?
- [ ] Web licence: confirm the Pangram Pangram licence covers web embedding of PP Lettra Mono, and which weights to ship (each OTF is about 73 KB)

## 1. Source of truth
- [x] `scripts/brand-assets.mjs`: replace the cross geometry (`GAP/BAR/TOP/LEFT/RIGHT/R`, `PIECES`, `inMark()`) with the chosen mark, and add the accent square as a second colour.
- [x] Re-run `node scripts/brand-assets.mjs` to regenerate everything in `apps/web/public/brand/` and `apps/web/public/favicon.svg`:
  - `shipwith-mark-white.svg`, `shipwith-mark-black.svg`
  - `shipwith-icon.svg`, `shipwith-icon-light.svg`
  - `shipwith-icon-{120,180,192,512,1024}.png`, `shipwith-icon-light-512.png`
  - `shipwith-mark-{white,black}-1024.png`
- [ ] New: lockup SVGs (mark plus wordmark, text outlined so they don't need the font) for docs, social cards and press.
- [x] Decide whether the accent square keeps its colour at favicon size, or goes single-colour below 32 px.

## 2. The app
- [x] `apps/web/src/components/ui.tsx`: replace `MARK_PATH` and `<Logo>` (the squircle tile plus the mark) with the new mark and accent.
- [x] Update every `<Logo>` call site (sizes may need retuning for the new proportions):
  - [x] `Sidebar.tsx:260`, plus the wordmark span on `:261` (today Switzer 17px semibold, -0.03em)
  - [x] `Landing.tsx:109-110` (nav) and `:419-420` (footer), including both wordmark spans
  - [x] `Auth.tsx:136`: the 72px hero on sign-in and sign-up (it has a hover rotation; check it still suits the mark)
  - [x] `Legal.tsx:14`: the back link
  - [x] `BrandPage.tsx:123-124, 143-148, 167, 177, 289`: the header, logo block, lockup, "Wordmark: Switzer Semibold" caption, type block and phone mockup
  - [x] `pages/brand/kobra/overlays.tsx:679, 867, 874` and `pages/brand/kobra/content.tsx:504, 518, 538` (Kobra demos)
- [x] Wordmark: a shared `<Wordmark>` component in PP Lettra Mono, so the five hand-styled "shipwith" spans can't drift again (today they mix -0.02em and -0.03em).
- [ ] `apps/web/src/components/marketing/PhoneScenes.tsx:360`: the lock-screen notification shows a ShieldCheck icon; use the new app icon.

## 3. Fonts
- [x] Copy the chosen PP Lettra Mono weights to `apps/web/src/assets/fonts/`. Only the files the site uses; the full family stays out of git (`/PP Lettra Mono/` is already ignored).
- [x] `apps/web/src/index.css`:
  - [x] Replace the PP Neue Montreal `@font-face` (lines 44–50) with PP Lettra Mono (Medium 500, Ultralight 200, plus italics if used).
  - [x] Set `--font-accent` (line 305) to `"PP Lettra Mono", var(--font-mono)…`. Also `--font-display`, if the wordmark and headings move to it.
  - [x] Update the licence comment (lines 26–29).
- [x] Remove `apps/web/src/assets/fonts/PPNeueMontreal-Italic.otf` and the `/PP Neue Montreal/` `.gitignore` line, unless it's kept.
- [x] Re-check every `font-accent` use with the new face (it's mono, so sizes and tracking will change):
  - [x] `Landing.tsx:147`: "never" in the hero h1, today italic
  - [x] `Landing.tsx:402`: "Close the laptop."
  - [x] `BrandPage.tsx:177`: the accent specimen line
- [ ] Optional: `<link rel="preload">` for the wordmark weight in `apps/web/index.html`, so the header doesn't flash.

## 4. Icons, PWA and meta
- [x] `apps/web/public/favicon.svg`: regenerated in step 1.
- [x] `apps/web/index.html`:
  - [x] `apple-touch-icon` (`shipwith-icon-180.png`)
  - [x] `theme-color` (`#f7f7f4`), if the palette changes
- [x] `apps/web/public/manifest.webmanifest`:
  - [x] the 192 and 512 icons, for both "any" and "maskable"
  - [x] the SVG icon
  - [x] the three shortcut icons
  - [x] `background_color` / `theme_color` (`#14120b`)
- [x] Maskable icon: give it its own file with the mark inside the 80% safe zone. Today the same PNG serves both purposes.
- [x] `apps/web/src/lib/theme.ts:25-26`: the theme-color values per theme.
- [x] `apps/web/vite.config.ts:23`: the service-worker precache list (bump it so installed apps pick up the new icon).
- [ ] PWA screenshots `apps/web/public/screenshots/chat-{narrow,wide}.jpg`: retake them (they still show an even older "S" tile).
- [ ] New: `og:image` / `twitter:image` (1200×630 with the lockup). Today there are none, and `twitter:card` is `summary`.
- [ ] New: a Safari pinned-tab `mask-icon`, if wanted.

## 5. Docs and other surfaces
- [x] `docs/DESIGN.md`:
  - [x] §8 Logo: the mark, wordmark spec, accent rule and clear space
  - [x] the type table (lines 79–83) and the licence notes (lines 95–108)
- [ ] `README.md` and the `docs/screenshots/*.png` files: retake the screenshots that show the logo (app-chat, landing-light, login, app-approval, app-panel-routines, app-palette, app-chat-light).
- [ ] CLI:
  - [ ] `apps/cli/src/tui.tsx:258`: the `◆ shipwith` header (the ◆ could become the accent square, e.g. `■`)
  - [ ] `apps/cli/src/index.ts:18`: the help header
  - [ ] `ORANGE` `#ff9500` (`tui.tsx:11`, `index.ts:12`): match the accent colour
- [x] `scripts/demo-video/build.mjs:45-46, 80, 105`: a third copy of the mark, plus the wordmark in Geist (whose font files no longer exist). Point it at the generated SVGs.
- [x] `/brand`: the Kobra section and its Logo demos (step 2).

## 6. Outside the repo (by hand)
- [ ] Google OAuth consent screen: upload the new 120px logo. A logo change can send the app back through brand verification (it was verified on Oct 24, 2026, per `docs/google-oauth-verification.md`).
- [ ] GitHub App (shipwith): upload a new logo in its settings.
- [ ] Sign in with Apple: the Services ID has no logo, so nothing to do.
- [ ] npm `shipwith` package page: shows the README only. Add the lockup to the README if wanted.
- [ ] Social profiles, the domain registrar or Vercel site for shipwith.si, and any decks.

## 7. Verify
- [x] `node scripts/check-design.mjs`, typecheck and build
- [ ] Look at it in light and dark, at desktop and 375px:
  - sidebar, landing nav and footer, sign-in, legal, /brand
  - the favicon in a browser tab
  - the installed PWA icon on iOS and Android
- [ ] Deploy, then check the favicon and manifest are served fresh. The service worker caches them; confirm the version bump.
