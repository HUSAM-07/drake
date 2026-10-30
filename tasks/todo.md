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

## P3 · Pipeline v2 (02-pipeline.md §11)

- [x] `packages/core/src/pipeline/`: the stages, a pure `decide(state, command) → events + effects` with
      `evolve` (the projection replays from the log), `evaluatePrWatch`, the merge/approval gates and
      the page's primary action, findings parsing, merge/dedupe, dispute carry-over and diff placement,
      prompts (council, revise, build with acceptance checklist, verify/review/CI/comment fixes, rebase,
      code review, PR text, review guide) with deterministic fallbacks, council diversity (`vendorOf`).
- [x] `apps/server/src/do/spec-task.ts`: one DO per task (`TASK` binding, migration tag `v2`). Receipts,
      events, projection and outbox in one `transactionSync`; FIFO effect worker on the alarm with 60 s
      leases, 5 tries with backoff; replay-safe effects re-run, `job.dispatch` is retired and re-sent as a
      new attempt of the same turn. Timers for the 2-minute watch tick (forced read every 30 min) and the
      monitor. Snapshot + events after `seq` (≤128, else a fresh snapshot).
- [x] AccountHub forwards v2 jobs by turn (`taskDispatch`, idempotent per turn attempt; secrets added at
      send time), their events and results, deploys (`taskDeploy`), and webhooks. v1 routes on a v2 task
      become v2 commands. Runner protocol 5: job ops `prepare`, `verify`, `review`, `rebase`, `cleanup`;
      `Shipwith-Turn:` commit trailers so a re-sent turn answers with its commit; MCP on build turns.
- [x] `SourceControl`: `findPullRequest`, `compare`, `readFile`, `getChecks`, `getFailedLogTail`,
      `listRemarks`, `submitReview`, `merge`, `watchFingerprint`; CI reads use their own read-only token.
      Webhooks `check_run`, `check_suite`, `workflow_run`, `status`, `pull_request` (synchronize,
      ready_for_review, reopened), `pull_request_review_comment`, `issue_comment` poke the watch.
- [x] Autonomy per project (`projects.autonomy`): humans merge by default (O4 as proposed); auto-merge
      and auto spec approval are opt-in. Merge from the app, deploy (existing targets), monitor, settle.
- [x] Orchestration MCP tools on `/api/mcp` with task tokens (`mcpt1`): `task_read`, `report_acceptance`,
      `request_human`, `link_pull_request`, `watch_pull_request`, `unwatch_pull_request`.
- [x] API: `PUT /api/projects/:id/pipeline`, `GET /api/coding/v2/tasks/:id?after=`,
      `POST …/commands` (person commands, idempotent by `commandId`), `GET …/diff?source=`.
- [x] Web: `/app/project/:id/task/:taskId` with the header action and its reason, stage strip, timeline,
      and the Spec, Changes, Checks, Review, Preview and Activity tabs; a Pipeline v2 toggle on Ship.
- [x] Tests: core `pipeline-{decide,watch,findings,scm}` (100 cases), runner protocol; server
      `spec-task.test.ts` (13, workerd, crash/replay); web `task.logic.test.ts` + `TaskPage.browser.test.tsx`;
      e2e `pipeline-v2` (33 checks, spec → settled) in CI.
- [ ] Before turning it on in production: apply 0013, give the GitHub App `checks`, `actions` and
      `statuses` read plus the new webhook events (a GitHub setting), deploy the server before a protocol 5
      CLI (older runners never get v2 jobs).
- [ ] Make v2 the default for new projects (02 §2.3), then delete `CodingPipeline` two weeks after the
      last v1 task.

### Review

**Verified.** Root `pnpm typecheck` and `pnpm test` green; all five e2e suites pass. Browser check of
the task page against a real v2 task from the e2e fakes (kept running with `E2E_KEEP=1`), at 1440 px:
review, changes, checks, spec, activity and a settled task.

**Found by the e2e, fixed.** `parseRunnerMessage` dropped unknown result fields, so verify results never
reached the server and a red check read as green; it now validates and keeps `checks`. The council's
re-review didn't see findings the writer claimed fixed, so reviewers re-raised and reopened them until
the cap; claims stay in the re-review until a reviewer closes them (`verified`).

**Decisions.** Rounds, findings and checks live in the projection (one JSON row), with a `turns` table
for job lookups; the spec's separate `rounds`/`findings` tables weren't needed. Dedupe uses word overlap
rather than embeddings. GitHub refuses REQUEST_CHANGES from the app on its own PR, so reviews fall back to
COMMENT (and to everything in the body if a line can't be placed). The PR writer and guide use the
`fast` role, with deterministic fallbacks. A job-build failure (GitHub token, api key) is a transport
error, so the turn retries.

**Left for later.**
- The spec editor's tracked suggestions for council edits (findings show beside the spec instead) and
  TipTap editing on the task page (a plain editor for now); the model picker (P2) on the task page.
- Verify's preview + Browser Rendering screenshot (04), monitor screenshots, console errors and Workers
  analytics; **Revert** from a regression and **Open fix task** with the evidence.
- Writer/builder handoff carries the spec and criteria, not yet the diff stat or last turns.
- `request_human` doesn't pause a running turn; answers reach the next turn's prompt only through the spec.
- The `gh pr create` parse in the runner (02 §5.1); agents use `link_pull_request` instead.
- The role policy `wait` (sleep until a usage window resets) isn't applied to v2 turns; they fail over.
