# Next phase: work items

Specs: `docs/plans/next-phase/`. Each phase keeps its checklist and review notes here.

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
