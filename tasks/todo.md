# Next phase: work items

Specs: `docs/plans/next-phase/`. Each phase keeps its checklist and review notes here.

## P1 · Runtime layer (01-runtimes.md §9)

- [x] `packages/core/src/runtime/`: types, one registry over api + agent drivers, capabilities with
      fallbacks, option descriptors, failure reasons + `redact`. Old modules re-export.
- [x] `openai-compatible` flavors: google, groq, deepseek, mistral, together, fireworks, cerebras,
      ollama, lmstudio (plus openai, xai, litellm, custom). Vendor differences are `quirks`.
- [x] `LLM.stream` for openai-compatible and anthropic; the shipwith driver streams.
- [x] The shipwith driver and spec quick edit run on any api connection (`resolveCodingLLM`).
- [x] Migration `0012`, `scripts/backfill-connections.mjs` and a lazy per-account migration,
      `apps/server/src/connections/*` and the §3.3 routes; `/api/providers*` and `/api/keys/*` are adapters.
- [x] Runner protocol v4: open agent ids, `status` / `probe { ids }`, side-effect-free probes, job failures.
- [x] Catalog: bundled JSON, R2 copy, merge, `GET /api/catalog`, `scripts/push-catalog.mjs`.
- [x] Roles: table, `resolveRole`, failover policy and cooldowns, deterministic handoff builder.
- [x] Sign-in flows (server): credentials, OpenRouter PKCE, terminal on the runner.
- [x] Tests: driver contract suite, replay reader + 11 converted fixtures, runtime unit tests, server
      `connections.test.ts`, e2e connections checks.
- [ ] Replace the converted fixtures with recordings from the real CLIs (`scripts/record/*`, a developer login).
- [ ] Before deploy: apply 0012, run the backfill dry run then `--apply`, deploy the server before a protocol 4 CLI.

### Review

**Verified.** Root typecheck and tests green: core 18 files (3 skipped by design: the harness can't
resume), server 57 tests in workerd (11 for connections: validation, AAD binding, scoping, delete
blocked by roles, default roles, credentials and PKCE flows, backfill once, the `/api/keys` adapters),
and e2e `providers` (plus the new connections checks), `subscription` (Claude plan on a protocol v4
runner) and `coding` against `wrangler dev` with 0012 applied.

**Decisions.** Old `connectors` rows migrate lazily on first read under derived ids, the same ids the
backfill script uses, so either can run first and a deleted connection doesn't come back. OpenRouter
jobs leave `llm.driver` unset so v3 runners still run them; other connections need protocol 4. Agent
connections come from runner reports, since runners live in the hub DO, not D1.

**Behaviour changes.** The shipwith agent streams (the e2e fixture answers SSE now). With no OpenRouter
key it and quick edits use another api connection instead of failing. Failed Claude Code turns carry
the redacted reason in `error` and `failure`, not in `result`. OpenAI reasoning models get
`max_completion_tokens` and no `temperature`.

**Left for later.** The runner-side PTY for terminal sign-in (the Mac app opens it locally), the web UI
(P2), ACP/OpenCode/Cursor (P7).

## P7 · More agent drivers (01-runtimes.md §1.1, §9)

- [x] `adapters/drivers/acp.ts`: one Agent Client Protocol session (initialize → session/new or
      session/load → session/prompt, session/update, session/request_permission, session/cancel) and
      flavors as data: `acp:gemini` (`gemini --experimental-acp`), `acp:grok` (`grok agent stdio`),
      `acp:goose` (`goose acp`), `acp:qwen` (`qwen --acp`).
- [x] `adapters/drivers/opencode.ts`: `opencode acp` through the same session, with OpenCode's own
      `plan`/`build` modes (session/set_mode) and session/set_model.
- [x] `adapters/drivers/cursor.ts`: `cursor-agent --print --output-format stream-json`, `--mode plan`,
      `--force`, `--resume`; probe `cursor-agent --version` + `cursor-agent status`.
- [x] Registered in `defaultDrivers()` (the runner probes and reports them), `RuntimeRegistry.get`
      resolves `acp:<flavor>`, drivers carry their own `vendor` and `login`, catalog entries for all six,
      a Grok compat rule (`<1.0.13`: `grok update`), runner-reported agents get connections by registry label.
- [x] Tests: contract suite over all nine agent drivers, with a `PENDING` table that names each
      required fixture not recorded yet and why; `acp.test.ts`, `cursor.test.ts`; recorder
      `test/replay/record.ts` (`RECORD=acp:grok,… vitest run test/replay/record.test.ts`).
- [ ] Record the pending scenarios (see `PENDING` in `drivers.contract.test.ts`), then delete each entry.
- [ ] Pick these agents in the coding UI (`apps/server/src/coding-api.ts` `DRIVERS`, the web picker): P2/P3.

### Review

**Recorded for real (Mac, 2026-10-31).** `unauthenticated/acp-gemini` (Gemini CLI 0.23.0),
`unauthenticated/acp-grok` and `outdated/acp-grok` (grok 0.2.3), then, after the user approved
`grok update`, `simple/acp-grok` and `multi_turn/acp-grok` (grok 1.0.70), all through the real driver
and a scrubber (home, hostname, user, install ids, the developer's skills, MCP servers and tool lists,
`redact()`; ACP `_vendor/...` notifications are left out). No frames were hand-written.

**Pending live checks, and why.** Gemini signs in with a Workspace Google account that needs
`GOOGLE_CLOUD_PROJECT` (over ACP that reads "Authentication required"). Grok's `approval` and
`plan_mode`: this Mac's `~/.grok/config.toml` sets `permission_mode = "always-approve"`, so grok never
asks and wrote `plan.txt` in a plan turn; those recordings were discarded. OpenCode's free tier is used
up. Goose, Qwen Code and `cursor-agent` aren't installed. Usage limits can't be provoked on purpose.

**Findings.**
- OpenCode 1.2.1's ACP server never answers `session/prompt` when the provider fails (its log says
  "Free usage limit reached"); the turn hangs until interrupted. Worth a stall timeout in the pipeline.
- Grok's useful error text is in JSON-RPC `error.data.message` ("Internal error" alone says nothing);
  the driver now includes `data`. "426 / Upgrade Required" classifies as `validation_error`, not retryable.
- With an expired login, Grok's ACP `authenticate` starts its browser OIDC flow, so drivers never call
  it: a signed-out agent fails with `unauthenticated` and the vendor's own sign-in command.
- Cursor's docs now call the binary `agent`; Grok installs an `agent` too, so we call `cursor-agent`.
- Grok's ACP approvals follow the user's own grok permission setting, and a client can't turn them
  back on: `grok agent stdio` has no `--permission-mode`, ignores `_meta.yoloMode: false`, and
  `GROK_CONFIG` can't set `ui.permission_mode`. So the ACP driver now guards plan turns on agents
  without a native plan mode: the first edit or command that starts or finishes without a permission
  request sends `session/cancel` and fails the turn (`permission_error`, not retried) with the agent's
  own setting to change. Recorded for real: `unasked_write/acp-grok` (grok 1.0.70 wrote `plan.txt`,
  we cancelled). The write itself has already happened by then; the guard stops the rest of the turn.

**Decisions.** OpenCode runs over `opencode acp` rather than `opencode serve` (HTTP + SSE): a
ProcessHost carries stdio only and the replay envelope records stdio, and its ACP server has resume and
native plan mode. ACP probes run `--version` only and report auth `unknown`: `initialize` lists sign-in
methods, not whether one is active. Plan turns on agents without a native plan mode (Gemini, Grok)
reject edit and execute permission requests through ACP's own approval channel. The contract suite
asserts `resetAt` only when the vendor's text says when (Gemini: "Try again later.").

## P6 · Testing infrastructure (06-testing.md §9)

- [x] `apps/server`: Workers-runtime tests (`@cloudflare/vitest-plugin` 1.4.11, the renamed
      `@cloudflare/vitest-pool-workers`, on vitest 4.1.12). The dev wrangler env, D1 migrations applied in
      `test/setup.ts`, and outbound fetch through `test/fakeFetch.ts` (unrouted calls throw).
- [x] First server suites: `api` (auth, tokens, CORS, `/api/me`, `/api/providers`, `/api/keys/*`),
      `connectors` (encryption at rest, scoping, upsert, `once()`), `github-webhooks` (signature, parsing,
      installations, per-delivery dedupe), `mcp` (run tokens, JSON-RPC envelope). 46 tests.
- [x] `apps/web`: vitest projects `unit` (Node) and `browser` (Chromium via `@vitest/browser-playwright`),
      `test/fakeApi.ts`, `test/fixtures.ts`. Tests: `lib/models.ts`, sidebar sections (moved out of
      `Sidebar.tsx` into `Sidebar.logic.ts`), and `RunStatus` in the browser. 18 tests.
- [x] Replay envelope in `packages/core/test/replay/`: `envelope.ts` (types, parse/validate, serialize,
      `<workspace>`), `recorder.ts` (a `ProcessHost` tee, the core of `scripts/record/*`), and `convert.ts`
      (the adapters.test.ts Claude/Codex fakes run through the real drivers; `CONVERT_FIXTURES=1` writes them).
- [x] e2e in CI: `scripts/e2e-ci.mjs` creates throwaway keys, a fresh local D1, the fakes and
      `wrangler dev --env dev` with `--env-file` (it never touches `.dev.vars`), then runs `providers`,
      `coding`, `subscription` and `social`. About 20s locally.
- [x] CI split as in §8: `typecheck`, `core`, `server`, `web`, `web-build`, `cli` and `e2e` (needs core
      and server), sharing `.github/actions/setup`.
- [x] Root `pnpm test` runs every package suite, then e2e. `pnpm test:packages` skips e2e.
- [ ] `desktop` job (§8): P5 adds it with `apps/desktop`.
- [ ] e2e flake budget (§9.4): once e2e has been green for a week, make it a required check in branch
      protection (a repo setting, not code).

### Review

**Versions.** The Workers pool needs vitest ≥ 4.1, so `apps/server` and `apps/web` use vitest 4.1.12
while `packages/core` stays on 3.2.7 (P1 is adding tests there). Moving core to 4 later is a one-line
bump once P1 lands. Web unit and browser tests share `vite.config.ts` via `mergeConfig`.

**Principles held.** Doubles only at the network (`fetch`) and the process boundary. No sleeps:
`fakeApi.next()` resolves on the request, and server tests await responses. Each server test signs up
its own account, so tests stay independent of storage isolation.

**Finding (product, not fixed here).** An MCP run token for a bot that no longer exists (deleted
mid-run) makes `tools/list` return HTTP 500 `internal_error` (`BotAgent.config` throws "bot not
initialised"), not the JSON-RPC "This turn is over". The agent sees a server error instead of a clean
end of turn.

**Coverage gaps left for later phases.**

- P1 (runtimes):
  - A replay reader (`test/replay.ts` replayHost) and fixtures in `test/fixtures/drivers/`.
    `convert.ts` produces the first four. The other required scenarios (`interrupt`, `plan_mode`,
    `usage_limit`, `unauthenticated`, `tool_error`) need real recordings.
  - The driver contract suite.
  - `connections.test.ts` in `apps/server/test`: create/validate/encrypt, delete blocked by roles, and
    backfill from `connectors`. `api.test.ts` already pins the `/api/providers` and `/api/keys/*`
    shapes the adapters must keep.
  - API-driver tests per flavor against the fake.
  - Live tests (`LIVE=1`).
- P2 (pipeline):
  - `spec-task.test.ts`: the DO (command → events → outbox, crash via `runInDurableObject` and a fresh
    stub, leases, FIFO).
  - `decide()` and `evaluatePrWatch` table tests.
  - The new webhook event types in `github-webhooks.test.ts`. Today's tests only cover `pr.closed`,
    `pr.review` and `installation`.
  - The `pipeline-v2` e2e suite.
- P3 (connect UX):
  - Browser tests for the add-connection wizard, the shared sign-in flow (each interaction kind), the
    model picker keyboard, roles reorder and the task page tabs.
  - Picker, role and git logic in `*.logic.ts` with unit tests.
  - Render budgets, with P8.
- Untested server areas today:
  - Bot DO turns (covered only by e2e).
  - Slack, Telegram and wake hooks.
  - Google and Apple sign-in callbacks (e2e `social` covers them end to end).
  - The board/hub state machine.
  - `Computer` (needs the fake `ctx.container` from §4).
  - The preview router (P4).
  - Maintenance cron.
  - Files and upload signatures.
- e2e:
  - `supabase` stays local-only (Postgres).
  - The full e2e run without `E2E_ONLY`: images, tools, widgets, notifications. It reuses the CI
    harness but isn't wired in, because it hasn't been run headless yet.

## P4 · Previews (04-previews.md §7)

- [x] Preview origin `c-<key>-<port>.<PREVIEW_DOMAIN>` (`apps/server/src/preview/`): 60 s `pv1` ticket →
      `__Host-swp` Partitioned cookie per label, hardening headers. No KV: the cookie is a signed grant naming
      the account, and the Computer re-checks its preview key.
- [x] `Computer.fetch` proxy via `getTcpPort(port).fetch` (Host → `localhost:<port>`, WebSockets bridged so
      HMR counts as activity), `ss` discovery, `/api/computer/servers` and `/previews(/screenshot)`.
- [x] Panel (`components/preview/*`) on Computer → Preview and beside the chat; agent tools `preview_url`,
      `preview_screenshot`, `preview_console`. Tests: `apps/server/test/preview-router.test.ts`,
      `apps/web/src/lib/preview.test.ts`. Vite HMR verified through the proxy in local `wrangler dev`.
- [ ] Deploy needs O3: wildcard DNS and a certificate for `*.preview.shipwith.si`, the Worker route, then
      `PREVIEW_DOMAIN` in the top-level vars (previews stay off until it's set). Then check a real container.
