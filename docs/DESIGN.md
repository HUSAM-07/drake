# Drake design system: Liquid Glass

The web app follows Apple's 2025 design language (**Liquid Glass**, introduced at
WWDC25), the Apple system color palette, the Human Interface Guidelines (HIG) type
scale, and concentric corner radii. Motion and primitives borrow from two React
libraries, **BoardUI** and **RareUI**.

All tokens live in [`apps/web/src/index.css`](../apps/web/src/index.css); primitives
live in [`apps/web/src/components/ui.tsx`](../apps/web/src/components/ui.tsx).

## 1. What Apple's guidance says, and how Drake applies it

| Apple guidance | In Drake |
| --- | --- |
| Liquid Glass belongs in the **navigation layer**, not the content layer. Avoid glass on glass. | Glass is used only for the sidebar, the floating chat toolbar, the composer, sheets, the inspector panel, the search palette, and the landing nav capsule. Messages, cards and lists stay flat. |
| There are two variants, **Regular** and **Clear**, and they shouldn't be mixed. Regular adapts and is legible over anything. Clear is for controls over media and needs a **dimming layer**. | `.glass` is Regular: blur 28px, saturate 185%, a specular rim and an adaptive tint. `.glass-clear` is Clear: lighter blur, a built-in dimming layer, white text. It's used only over saturated media (the gradient CTA). |
| **Concentricity**: a shape's radius is its parent's radius minus the padding. Capsules suit controls. | `--radius-2xl: 34px` for floating panels, with inner rows at 14px inside 10px padding. Every button, chip, segmented control and input bar is a **capsule** (`border-radius: 999px`). Avatars are app-icon squircles (`corner-shape: squircle` where supported). |
| Content can **scroll beneath** floating bars (the scroll edge effect). | `.scroll-edge` masks the message list, so content dissolves under the glass toolbar and composer. |
| Specular highlights and lensing make the material feel physical. | Every glass surface has an inset top highlight, a soft-light sheen and a 0.5px edge. On Chromium, `.lens` adds real **refraction**: an SVG `feDisplacementMap` inside `backdrop-filter` (`GlassDefs`), with a map that leaves the centre undistorted and bends only the rim. Other browsers fall back to frosted glass. |
| Respect Reduce Transparency and Reduce Motion. | `prefers-reduced-transparency` swaps glass for solid surfaces, and `prefers-reduced-motion` disables the drift, shimmer and typing animations. |

## 2. Color: Apple system palette

| Token | Light | Dark |
| --- | --- | --- |
| `--sys-blue` (tint, links, primary) | `#007AFF` | `#0A84FF` |
| `--sys-orange` (Drake brand ember, attention) | `#FF9500` | `#FF9F0A` |
| `--sys-green` | `#34C759` | `#30D158` |
| `--sys-red` | `#FF3B30` | `#FF453A` |
| `--sys-indigo` | `#5856D6` | `#5E5CE6` |
| `--sys-purple` | `#AF52DE` | `#BF5AF2` |
| `--sys-pink` | `#FF2D55` | `#FF375F` |
| `--sys-teal` | `#30B0C7` | `#40C8E0` |
| `--sys-yellow` | `#FFCC00` | `#FFD60A` |
| Background (grouped) | `#F2F2F7` | `#000000` |
| Surface (secondary grouped) | `#FFFFFF` | `#1C1C1E` |
| Label / secondary / tertiary | `#000` / `rgba(60,60,67,.6)` / `.3` | `#FFF` / `rgba(235,235,245,.6)` / `.3` |
| Fills | `rgba(120,120,128,.08–.2)` | `rgba(118,118,128,.18–.36)` |

> Apple doesn't publish fixed hex values for its colors, because they're adaptive.
> These are the widely used community-measured values (the pre-iOS 26 set; some
> sources report that `systemBlue` moved slightly in 2025). Each value is set in
> exactly one place.

**Semantic use:**

- Blue is the interaction tint: primary buttons, user bubbles (iMessage), links,
  selection.
- Orange is Drake's brand and means "needs you": approvals and waiting status.
- Green means idle or OK and is used for switches.
- Each tool category has its own system color (shell: gray, files: teal, web: blue,
  memory: pink, routines: orange, team: purple), shown as filled circles on the tool
  chips.

## 3. Typography: HIG text styles

The font stack is `-apple-system, "SF Pro Text"/"SF Pro Display"`, which renders real
SF Pro on Apple devices, with **Inter** (opsz) as the closest open fallback. Serif
accents use `New York` with an `Instrument Serif` fallback. The scale follows the HIG
Dynamic Type defaults:

| Style | Size / leading | Used for |
| --- | --- | --- |
| Large Title | 34 / 41, bold | page titles (Inbox, Computer…), bot name on an empty chat |
| Title 1 / 2 / 3 | 28/34 · 22/28 · 20/25 | sheet titles, section headings |
| Headline / Body | 17 / 22 | approval titles, landing body copy |
| Callout / Subhead | 16/21 · 15/20 | chat bubbles (16), sidebar rows (15) |
| Footnote / Caption | 13/18 · 12/16 · 11/13 | metadata, timestamps, badges |

Tracking is tightened as size grows: −0.012em for body text, and −0.03 to −0.045em for
display type.

## 4. Components

| Component | Notes |
| --- | --- |
| **Sidebar** | A floating Regular-glass panel over a slowly drifting wallpaper. Rows use 34px squircle avatars, and the selected row is a raised white pill. Badges are system-colored capsules. |
| **Chat** | A floating glass toolbar capsule shows the bot name and status. User messages are blue iMessage bubbles. `send_to_user` messages are gray bubbles marked "Sent to you". Tool calls are capsule chips with tinted icons that expand with a spring. The typing indicator is iMessage-style. |
| **Approvals** | An iOS alert-style card ("Allow Engineer to run a command?") with an Auto Review footnote and two capsule actions: *Don't Allow* and *Allow*. |
| **Composer** | A floating glass capsule with lensing and a blue `arrow.up` send button that grows when there's text to send. |
| **Inspector** | A glass sheet with a sliding **segmented control** (Motion `layoutId`), iOS grouped lists and **iOS switches** (React Aria `Switch`). |
| **Sheets** | React Aria `ModalOverlay`/`Dialog`, which handle focus trapping, Esc and outside-click dismissal. They're shown as glass sheets that spring in from 96% scale. |
| **Search (⌘K)** | Spotlight-style: a large glass search capsule with a glass results list below it, and the selected row filled blue. |
| **Toasts** | Dynamic Island-style black capsules that drop from the top centre, with an animated blur and scale. |
| **Pages** | iOS Settings layout: a large title with an app-icon glyph, then grouped inset cards. |

## 5. Borrowed from BoardUI and RareUI

- **BoardUI** (a React design system for agentic interfaces, built on **React Aria
  Components** with Tailwind v4). Its CLI (`npx boardui add`) fetches source from
  `boardui.com`, which this build environment can't reach, so Drake adopts its
  foundation directly: `react-aria-components` for accessible sheets and switches, plus
  BoardUI's agent-UI patterns (chat, composer, sidebar and inspector as one system).
- **RareUI** (an MIT-licensed collection of animated React components with Framer
  Motion and Tailwind). Its CLI fetches from `rareui.in`, also unreachable here, so its
  signature pieces are recreated in Drake's own tokens:
  - the **glass shimmer button**: a frosted surface with a looping light streak on a
    2.5s cycle (`.shimmer` + `LiquidButton shimmer`)
  - the **liquid button**: spring press and hover physics (`LiquidButton`, Motion)

When those sites are reachable, run `npx boardui add …` or `npx rareui add …` to pull
the originals and compare.

## 6. Character

- **ASCII Drakeposting in the hero.** The hero is a two-panel "Drakeposting" meme drawn
  in ASCII: a caricature of Drake (the artist) turning away with a palm up at "Agents
  that clock out when you close the laptop" (*nah*), then grinning and pointing at
  "Drake, the always‑on agent" (*yeah*). Each panel is about 120×36 characters,
  generated by `scripts/ascii-drake.mjs` from original vector caricatures in
  `scripts/art/drake-{nah,yeah}.svg` (buzz cut, sculpted beard, puffer jacket). Grey
  levels set the glyph density along `" .:-=+*#%@"`.
  - The art is painted with an ember gradient and scans in on load. Its glyphs shimmer
    along the shading ramp, so it never sits quite still, and all motion stops under
    reduced motion.
  - The copy beside it: "Meet Drake, the *always‑on* agent." / "It works nights, skips
    lunch, and only bugs you when it actually matters. Your coffee machine could
    never." There's also a terminal quip: `drake@cloud ~ % uptime → 24/7 · 0 naps ·
    started from the bottom`.
  - It's an affectionate caricature, not a likeness traced from a photo. The footer
    says Drake (the agent) isn't affiliated with Drake (the artist). Before a public
    launch, have someone check right-of-publicity and endorsement rules for your market.
    To swap it out, render `<AsciiDrake />` instead: the original ASCII dragon (from
    Lorc's "Spiked dragon head", [game-icons.net](https://game-icons.net), CC BY 3.0)
    is still in `components/drake-ascii.ts`.
- An animated aurora (Apple orange, blue and purple) behind the landing page and sign-in
  card, and a calm drifting wallpaper behind the app's glass.
- Glossy app-icon avatars for every bot, with a pulsing status orb while it works.
- An ember app icon for Drake, and display headlines in an ember gradient with serif
  italics ("Teammates that *never* clock out.").
- Spring physics everywhere (`stiffness 420, damping 34`): messages rise in, sheets
  bloom, chips expand, and the send button swells when there's something to send.

## Sources

- Apple WWDC25, *Meet Liquid Glass*: <https://developer.apple.com/videos/play/wwdc2025/219/>
- Apple WWDC25, *Get to know the new design system* (concentricity, capsules): <https://developer.apple.com/videos/play/wwdc2025/356/> · notes: <https://wwdcnotes.com/documentation/wwdc25-356-get-to-know-the-new-design-system/>
- Apple HIG, Typography: <https://developers.apple.com/design/human-interface-guidelines/foundations/typography/>
- Regular vs Clear glass: <https://sarunw.com/posts/glass-effect-regular-vs-clear/>
- CSS and SVG Liquid Glass techniques: <https://css-tricks.com/getting-clarity-on-apples-liquid-glass/>, <https://medium.com/ekino-france/liquid-glass-in-css-and-svg-839985fcb88d>
- iOS system colors (community values): <https://gist.github.com/CreatureSurvive/1788cd3d2587886ff70344e716c5af53>, <https://blog.verslu.is/xamarin/ios-macos-dark-mode-dynamic-colors-overview/>
- BoardUI: <https://www.boardui.com/>, <https://github.com/BoardUI/boardui>
- RareUI: <https://github.com/Codewithswappy/RareUI>, glass shimmer button docs: <https://mintlify.wiki/Codewithswappy/RareUI/components/glass-shimmer-button>
