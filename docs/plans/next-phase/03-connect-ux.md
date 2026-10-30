# 03 · Connect-your-models UX, model picker, and the coding views

Status: proposal (2026-10-30). Phase **P2** (and P8 for the audit). Depends on P1's API.

Design constraints that don't change: shadcn radix-nova primitives in `apps/web/src/components/ui`,
Phosphor icons only, brand tokens from `apps/web/src/index.css` (`--brand` electric blue for primary
actions and running state, `--flare` orange used sparingly for the one thing that needs attention),
`scripts/check-design.mjs` must pass. Reuse before building: `kobra/file-diff`, `kobra/plan-card`,
`kobra/task-list`, `kobra/reasoning-steps`, `kobra/code-block`, `ui/trace`, `ui/tree-view` already exist
(mostly showcased on `/brand`, not used in the app yet).

## 1. Information architecture

Today model keys live in **Settings → Marketplace** next to Telegram and Supabase, and the Claude
plan's setup lives in the composer's model menu and the Ship tab's Connect cards. Three places, three
looks.

New: **Settings → Models** becomes its own section, above Marketplace. Marketplace keeps non-model
apps (Google, Supabase, Telegram, Slack, GitHub, Cloudflare, Vercel). The model tiles in Marketplace
become links into Models.

```
Settings
├── General · Profile · Appearance · Notifications
├── Models                      ← new
│   ├── Connections             (list + detail)
│   ├── Roles                   (who writes specs, who reviews, who codes…)
│   └── Usage                   (limits per connection, API-equivalent spend)
├── Marketplace                 (apps, minus model keys)
└── Developer                   (tokens, runners → "This Mac" when in the Mac app)
```

Routes: `/app/settings/models`, `/app/settings/models/:connectionId`, `/app/settings/models/roles`,
`/app/settings/models/usage`, `/app/settings/models/new` (wizard).

## 2. Connections page (master-detail)

At ≥ 768px a `17rem | 1fr` grid; below, the list and detail stack with a back button.

**List row**: provider mark (`ProviderMark`), label, a one-line status (headline · detail), and a
`Switch` to disable. A coloured dot appears **only** for warning or error, so healthy rows stay quiet.
Under the label, a muted chip says where it runs: `This Mac`, `MacBook Pro (runner)`, `Cloud computer`,
`shipwith servers`. Usage bars (thin, `--brand`; ≥ 90% turns `--flare`) show for subscriptions.
Header: **+ Add connection** and a ghost "Checked 2m ago" refresh button.

**Status copy** (adapted from T3 `providerStatus.ts`, in order):

| Condition | Headline | Detail | Next action |
|---|---|---|---|
| no status yet | Checking… | Waiting for {host} to report. | — |
| host offline | {host} is offline | Start shipwith on {host}, or open the Mac app. | Copy command |
| disabled | Off | Not used for new work. | Turn on |
| not installed | Not installed | `{cli}` isn't on {host}'s PATH. | Install (opens terminal with command) · Set path |
| unauthenticated | Signed out | Sign in to your {vendor} account. | Sign in |
| key rejected | Key rejected | {vendor} said: {redacted message}. | Replace key |
| usage limit | Limited until {time} | {window} at 100%. Roles fail over to {next}. | View roles |
| advisory | Update recommended | {message} | Update (command chip) |
| ok (subscription) | Signed in · {plan} | {email, redacted} | — |
| ok (key) | Connected | {models} models · key ending {last4} | — |

**Detail sections**: Status (with Refresh), Name and colour, Sign-in (the shared flow component, §3),
Where it runs (host picker for agent connections: a runner, the cloud computer, or "any of my
machines"), Advanced (binary path, base URL, extra env), Models (catalog-merged list with toggles to
hide, and "Update required" rows), Danger zone (Sign out / Remove, with what it stops:
"Sign out of Claude on MacBook Pro? Running tasks on this connection stop. History is kept.").

## 3. One sign-in flow component

`<ConnectionAuth flow={AuthFlow} />` renders the server-owned flow from 01 §7 and is used in the
detail page, the wizard, onboarding and the in-chat recovery banner. Never a second implementation.

| `interaction.kind` | Renders |
|---|---|
| `browser` | **Open sign-in** + copy link. If `acceptsCallbackPaste`: "If the last page doesn't load, paste its address here" + **Continue**. |
| `device_code` | The code large in mono with copy, **Open {vendor}**, and "Waiting for you to finish…" |
| `terminal` | An embedded terminal (reuse `computer/TerminalView.tsx`) running on the connection's host, with the command typed but not run: "Check the command, then press Enter." |
| `credentials` | Generated fields (secret → password input with show/hide), **Connect**; on submit, "Checking the key…" while it lists models |

Phase copy: "Starting…", "Finish signing in in your browser.", "Finish in the terminal below.",
"Checking your account…", "Signed in." Buttons: Sign in → Cancel (while active) → Try again →
Change account; Sign out. Errors keep the user in place with the vendor's (redacted) reason.

## 4. Add-connection wizard

`/app/settings/models/new`, a three-step dialog (Source → Account → Check), steps clickable once done.

1. **Source**, three groups of cards:
   - **Use a subscription** (runs on your machine): Claude (Pro/Max), ChatGPT (Plus/Pro via Codex),
     Cursor, Gemini, Grok, OpenCode. Each card says what it needs: "Claude Code on your Mac".
   - **Use an API key**: OpenRouter (one-click), Anthropic, OpenAI, Google, xAI, Groq, DeepSeek,
     Mistral, Together, Fireworks, Cerebras, LiteLLM proxy, Any OpenAI-compatible URL.
   - **Run locally** (Mac app only, hidden on web): Ollama, LM Studio.
   A search box filters all three. A short line under the group explains the trade-off: "Subscriptions
   cost nothing extra but run only on your machines. Keys work everywhere, billed by the provider."
2. **Account**: label (prefilled "Claude · personal"), colour, host (for subscriptions: list of the
   user's runners with online state; if none, the "Get the Mac app / run `npx shipwith runner`"
   panel). For keys: the credentials fields.
3. **Check**: the shared flow component until `succeeded`, then a summary: "Signed in as
   a•••@gmail.com · Max · 23 models." and **Use it for…** quick toggles that write roles (§5). **Done**.

## 5. Roles

`/app/settings/models/roles`, with a project override toggle on each project's settings.

| Role | Default resolution |
|---|---|
| Spec writer | best `frontier` model on an agent connection (it reads the repo) |
| Spec reviewers (1-2) | `frontier`/`strong` models from vendors other than the writer's |
| Builder | the spec writer's connection, `strong` or better |
| Code reviewers (1-2) | like spec reviewers |
| PR writer, review guide | a `fast` model |
| Background (heartbeats, routines) | cheapest `fast` API model (today's `backgroundProvider`) |

Each role is a vertical **chain** of chips (`connection mark · model · effort`), reorderable by drag
(`@dnd-kit` is not a dependency yet; use the existing list reorder pattern or add it), with "+ Add
fallback". Below the chain: "When a link hits its usage limit: **Fail over** / **Wait up to {n} min**".
A "Defaults" badge marks roles nobody has edited; editing pins them.

## 6. Model picker and coding views

### 6.1 Model picker (replaces `ModelMenu` in `chat/ComposerTools.tsx`)

- Popover with a 44px **rail** of connection marks (★ Favorites first; each mark tinted with the
  connection's colour), a search box, and a list. Searching or Favorites mixes connections, so rows get
  a second line with the connection.
- Row: label, `New` / `Update required` / `Limited` badges, a ★ on hover, a reserved check column,
  `⌘1-9` hints. Disabled rows say why in a tooltip.
- Footer for a connection that isn't ready: its status headline + **Open settings** (deep link). Never
  hide a connection's models silently.
- **Traits beside the model**: the chip reads as one phrase, "Opus 5.5 · High ⚡". The traits menu
  is rendered from `Model.options` descriptors; "Provider default" is an explicit choice.
- **Lock after the first turn** to connections with the same `continuationKey`; others are disabled
  with "Starts a new session — use Hand off instead".
- On a new spec, **Shift-click** to pick several builders: one spec, N tasks, N branches, compare PRs
  (later in P3; the picker supports multi-select from day one).

### 6.2 Task page (from 02 §10)

| Tab | Content | Reuse |
|---|---|---|
| Spec | TipTap document with council suggestions and an open-questions checklist | `coding/spec/*` |
| Changes | Diff with source picker: **All changes** / **Latest turn** / **Turn n** / **Commit**; split/stacked, hide whitespace, hide tests, file tree; select lines to **comment** → the comment becomes a chip in the feedback box | `kobra/file-diff`, `ui/tree-view` |
| Checks | Verify results and GitHub checks, newest failure expanded with its log tail | `ui/trace` |
| Review | AI findings grouped by file with severity, status (open/fixed/disputed); the review guide as numbered stops; **Ask about this stop** | `kobra/plan-card`, `kobra/task-list` |
| Preview | The preview panel (04 §4) | — |
| Activity | Agent events folded per turn (today's `Activity`) | `ui/trace`, `kobra/reasoning-steps` |

The header has a **state-derived primary action** (T3 `GitActionsControl.logic.ts`): Approve spec /
Answer 2 questions / Retry setup / Open PR / Merge (squash) / View deploy, each disabled with a specific
reason when the gate doesn't hold ("CI is still running: 3 of 5 checks").

## 7. Onboarding and recovery

- **First run** gets a step "Connect your intelligence" between profile and first bot: the wizard's
  Source step inline, with "Skip for now". In the Mac app, the subscriptions group checks this Mac
  immediately ("Claude Code found · signed in as …") so connecting is one click.
- **In-chat banner** (`ProviderStatusBanner` in T3): when the bot's or task's connection is signed
  out, limited or offline: "Claude · work is signed out · **Sign in**". Dismissal is keyed to the
  status, so a new failure shows again.
- **Failover notices** in the run status row (`chat/RunStatus.tsx`): "Hit Claude's 5-hour limit ·
  continued on OpenRouter · Sonnet".

## 8. UI audit and polish (P8)

A standing loop, run per area after P2 and P3 land: open each route in the browser preview at 1440,
1024 and 390 widths, light and dark; check spacing rhythm, type scale, empty/loading/error states,
focus rings, keyboard paths, and streaming render counts (06 §5). Write findings to
`tasks/ui-audit.md`, fix in small PRs. Areas in order: Settings → Models, model picker, task page,
Ship tab, chat, sidebar, onboarding, landing.

## 9. Work items (P2)

1. `components/settings/models/*`: Connections list/detail, wizard, Roles, Usage; route wiring in `SettingsModal`.
2. `components/connect/ConnectionAuth.tsx` (shared flow), replacing `ProviderKeyCard`/`OpenRouterCard` internals.
3. `components/chat/ModelPicker/*` replacing `ModelMenu`; traits from descriptors; favorites in `lib/store.ts`.
4. `lib/connections.ts` → `useConnections()`, `useRoles()`, `useCatalog()` against the new API.
5. Onboarding step, recovery banner, failover notice.
6. Tests (06 §5): logic in `*.logic.ts` with unit tests (status derivation, picker filtering, role
   defaults); browser tests for the wizard and picker keyboard paths.
