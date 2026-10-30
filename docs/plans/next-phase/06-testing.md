# 06 · Testing: unit, contract, replay, Workers runtime, browser

Status: proposal (2026-10-30). Phase **P6** builds the infrastructure; every other phase adds its tests.

## 0. Today

| Layer | Tests | In CI |
|---|---|---|
| `packages/core` | vitest, 15 files, 216 tests (providers, drivers vs recorded transcripts, GitHub JWT/webhooks, stage machine, auto mode, router, context…) | yes |
| `apps/server` | none (`"test": "echo 'covered by scripts/e2e.mjs'"`) | no |
| `apps/web` | none (screenshots only) | build + design guard |
| `apps/cli` | `--version` / `--help` smoke | yes |
| e2e | `scripts/e2e.mjs` (1,399 lines) against `wrangler dev` + fake OpenRouter/GitHub/agents | **no** (local only) |

## 1. Principles (adopted from T3's `docs/orchestration-v2/testing-strategy.md`)

1. **Doubles only at true boundaries**: a process (fake CLI binaries or replayed transcripts), the
   network (fake vendor APIs), the clock, ids, the filesystem. Never mock our own pipeline, drivers,
   normalizers or DOs.
2. **Replay, don't hand-write protocol frames.** "A test that drives the adapter with hand-written
   frames is a guess about the protocol." Record real sessions once, replay them forever.
3. **No sleeps, no polling** in tests. Await a persisted event, drain the outbox, or advance a fake clock.
4. **A bug fix starts with a failing test.**
5. **Logic out of components**: anything with branches lives in `*.logic.ts` and gets a unit test;
   components get a few browser tests for interaction paths.

## 2. Driver contract suite (P1)

`packages/core/test/contract/drivers.contract.test.ts` runs the same scenarios against every
registered driver with its replay fixture:

```ts
describe.each(registry.list())("$id contract", (driver) => {
  it("declares capabilities that its fixtures exercise");          // no capability on that fails
  it("probe has no side effects");                                  // fake host records every spawn/exec
  it("simple turn: events are upserts with stable ids");
  it("multi turn resumes the same session")                          .skipIf(!driver.capabilities.sessions.resume);
  it("interrupt before the first event is a race, not a crash")     .skipIf(!driver.capabilities.turns.interrupt);
  it("usage limit maps to {reason: 'usage_limit', resetAt}");
  it("unauthenticated maps to {reason: 'unauthenticated'}");
  it("error text is redacted before it leaves the driver");
  it("plan mode makes no writes");                                   // fake host denies and records writes
});
```

### 2.1 Replay transcripts

Envelope (NDJSON, from T3 `packages/provider-testing/src/replayTranscript.ts`):

```jsonc
{"kind":"meta","driver":"codex","protocol":"app-server","version":"0.98.0","scenario":"multi_turn"}
{"kind":"expect_outbound","frame":{"method":"initialize","params":{"clientInfo":{"name":"shipwith"}}}}
{"kind":"emit_inbound","frame":{"id":1,"result":{"userAgent":"codex/0.98.0"}},"afterMs":0}
{"kind":"exit","code":0}
```

- `expect_outbound` asserts what we send (so a test proves we sent the right commands, not only that
  we parse replies). `<workspace>` placeholders are materialised per run.
- Recorders: `scripts/record/{claude,codex,acp,opencode,cursor}.mjs` run the real CLI through a tee
  that writes the envelope. Recording is part of "adding a driver" and needs the developer's login,
  never CI's.
- Fixtures live in `packages/core/test/fixtures/drivers/<scenario>/<driver>.ndjson`. Required
  scenarios per agent driver: `simple`, `multi_turn`, `interrupt`, `approval`, `plan_mode`,
  `usage_limit`, `unauthenticated`, `tool_error`.
- The existing recorded transcripts for Claude Code and Codex convert to this envelope in P1.
- **Live tests** (`LIVE=1`, skipped in CI) run the same scenarios against installed CLIs, to catch
  version drift. A weekly scheduled run on a self-hosted Mac runner is a later nice-to-have.

### 2.2 API driver tests

Each `openai-compatible` flavor and `anthropic` run against `scripts/fake-openrouter.mjs`, which
grows per-vendor quirks (Gemini's OpenAI endpoint shapes, Groq's `x-ratelimit-*` headers, 402/429
bodies). Streaming tests feed recorded SSE bodies.

## 3. Pure logic (unit, `packages/core/test`)

| Module | Cases |
|---|---|
| `resolveRole` / failover | skips disabled, signed-out, offline, cooling-down links; `wait` vs `failover`; all links exhausted |
| handoff builder | budget caps, never truncates the newest instruction, deterministic output |
| catalog merge | live ∪ catalog, `minCliVersion` → `update_required`, newer `updatedAt` wins, invalid remote rejected |
| capability fallbacks | one table test per missing capability |
| `decide()` (pipeline) | table tests: (state, command) → (events, effects), incl. idempotent duplicates |
| `evaluatePrWatch` | port T3's cases: newly failed only, required gate once, watermark + boundary ids, own comments ignored, unknown mergeability, no-checks alarm, head move reset, wake cap, rate-limit pause |
| findings merge | dedupe by section/quote, disputes carried across rounds, out-of-hunk lines to summary |
| redact | URLs with tokens, `Bearer`, `sk-…`, `sk-ant-…`, `AIza…` |
| runner protocol v4 | unknown driver ids accepted and flagged, size caps, v3 mapping |

## 4. Server in the Workers runtime (P6)

Add `@cloudflare/vitest-pool-workers` to `apps/server` (`vitest.config.ts` with
`defineWorkersConfig`, the dev wrangler env, D1 migrations applied in `setupFiles`). Tests run inside
workerd with real D1, KV, R2 and DO storage (Miniflare); outbound `fetch` to vendors is intercepted
with `fetchMock` or routed to the fake servers.

| Suite | What |
|---|---|
| `connections.test.ts` | create/validate/encrypt, list hides secrets, delete blocked by roles, backfill from `connectors` |
| `spec-task.test.ts` | DO: command → events → outbox; crash by aborting the DO mid-effect (`runInDurableObject` + a fresh stub) and checking replay-safe vs process-bound handling; leases; per-task FIFO |
| `github-webhooks.test.ts` | signature check, each new event type → the right command |
| `preview-router.test.ts` | ticket verify/expiry, cookie, host rewrite, WS upgrade passthrough to a fake Computer |
| `mcp.test.ts` | run tokens scoped and expiring; task tools |
| `api.test.ts` | auth, the old `/api/providers` adapters keep their shape |

Containers can't run in vitest; the `Computer` is tested through its container-free paths and a fake
`ctx.container` that serves `getTcpPort(port).fetch` from a local handler.

## 5. Web (P6, used by P2/P3)

`apps/web/vitest.config.ts` with two projects:

- `unit`: `*.test.ts` for `*.logic.ts` (status derivation, picker filtering and keyboard model, role
  defaults, git quick action, diff source picker state).
- `browser`: `*.browser.test.tsx` in real Chromium via `@vitest/browser` + Playwright, rendering
  components with a fake API (`test/fakeApi.ts`, MSW-style handlers over `fetch`). Paths: the add-
  connection wizard end to end, the shared sign-in flow for each interaction kind, model picker
  keyboard, roles reorder, task page tabs.
- **Render budgets** (later, with P8): count commits with a React DevTools-hook counter during "stream
  an assistant turn" and "type in composer"; fail if a budget is exceeded (T3 `test/renderCounter.ts`).

## 6. Mac app (P5)

- Unit (vitest, node): shell-env marker parsing (noisy rc files, missing markers, timeout), runner
  supervisor backoff and readiness, IPC origin checks, manifest merge script.
- Packaged smoke test in CI: mount the DMG, launch with `--smoke-test` against a stub API, exit 0
  when the window loaded and the runner child connected.

## 7. End to end in CI (P6)

Make `scripts/e2e.mjs` run in GitHub Actions: start `fake-openrouter` (which mounts the fake GitHub,
Cloudflare, Vercel and agents), `wrangler dev --env dev` with local D1, then the e2e suites
`providers`, `coding`, `subscription`, `social`. `supabase` stays local-only (needs Postgres). Add a
`pipeline-v2` suite in P3: spec → council (scripted fake models) → build (fake Claude) → verify → PR
(fake GitHub) → AI review → checks fail → fix → checks pass → merge → deploy → monitor → settled.

## 8. CI layout after P6

```yaml
jobs:
  typecheck:   pnpm typecheck
  core:        pnpm --filter @shipwith/core test            # unit + contract + replay
  server:      pnpm --filter @shipwith/server test          # vitest-pool-workers
  web:         pnpm --filter @shipwith/web test             # unit + browser (playwright chromium)
  web-build:   pnpm --filter @shipwith/web build            # includes design guard
  cli:         pack + smoke
  e2e:         scripts/e2e.mjs (needs: core, server)
  desktop:     on apps/desktop changes: unit + unsigned package + smoke (macos runner)
```

## 9. Work items (P6)

1. `apps/server` vitest-pool-workers setup, first suites (`connections` can start against today's
   `connectors`, then move with P1), `api.test.ts` for current routes.
2. `apps/web` vitest projects (unit + browser), `test/fakeApi.ts`, first tests on existing logic
   (`lib/models.ts`, `components/chat/RunStatus` logic, sidebar ordering).
3. Replay envelope + converter for existing Claude/Codex transcripts; recorder scripts.
4. e2e in CI with the fake servers; flake budget: a failing e2e blocks merge only after it's been green for a week.
5. CI workflow split as in §8.
