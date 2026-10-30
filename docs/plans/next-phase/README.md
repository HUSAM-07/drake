# Next phase: bring-your-own intelligence, spec-to-PR v2, previews, and a Mac app

Status: proposal (2026-10-30). Nothing in this folder is built yet. It comes from a full read of
[pingdotgg/t3code](https://github.com/pingdotgg/t3code) at `32ecd717` and a map of our own code at
`6768fc3`. Where we copy T3 Code, the T3 path is cited so the implementer can read the original.

shipwith has two use cases (always-on agents, and coding work where a spec goes in and a PR comes
out). This phase is about the second one and about everything that feeds it: **which models do the
work, how users connect them, how the work is checked, how users see it running, and where it runs.**

| Spec | What it covers |
|---|---|
| [01-runtimes.md](01-runtimes.md) | One adapter model for every source of intelligence: subscriptions (Claude, ChatGPT/Codex, Cursor, Gemini…), API keys (OpenRouter, Anthropic, OpenAI, Google, xAI, Groq…), local models. Connections, capabilities, model catalog, usage limits, roles and failover. |
| [02-pipeline.md](02-pipeline.md) | Spec-to-PR v2: a spec council of strong models, implementation, verification, an idempotent PR step, AI code review with a fix loop, a review guide for the human, merge policy, CI and PR watching, post-deploy monitoring and settlement. |
| [03-connect-ux.md](03-connect-ux.md) | Settings → Models, the add-connection wizard, one sign-in flow component, roles, the model picker, onboarding and in-chat recovery. |
| [04-previews.md](04-previews.md) | Live previews of dev servers in the cloud Computer and on your Mac, the preview panel, screenshots for agents and PRs. |
| [05-desktop.md](05-desktop.md) | The shipwith Mac app (signed, notarized DMG with auto-update) built like T3 Code's: Electron shell, embedded runner, menu bar, local previews. |
| [06-testing.md](06-testing.md) | Unit, contract, replay, Workers-runtime and browser tests, and what runs in CI. |

---

## 1. Goals

1. **Any intelligence, one model.** A user connects a Claude Max plan, a ChatGPT plan, an OpenRouter
   key and a local Ollama, and every one of them can draft specs, review, code or answer chat, with
   the same status, usage and failure semantics. Today we have two unrelated notions ("provider" for
   chat, "driver" for coding) and several places hard-wired to OpenRouter.
2. **Every feature becomes a reviewed spec.** The spec is written by the user's best model and
   challenged by models from other vendors before anyone writes code.
3. **Follow-through.** After the code: verification, PR, AI review and fixes, a human-friendly
   review guide, merge, CI watching, deploy and post-deploy checks, then settlement. Today the
   pipeline stops caring once the PR exists (no CI, no AI review, no monitoring).
4. **See it running.** Live previews of what the agent built, in the cloud and on your Mac.
5. **A Mac app.** Subscriptions are only allowed to run on the user's own machine, so the best
   home for them is a desktop app that keeps the runner alive and previews localhost.
6. **Tested like infrastructure.** Every adapter has contract and replay tests; the server and web
   get the unit tests they don't have.

Non-goals for this phase: billing (see `../billing-inference-infra.md`), Linux and Windows desktop
builds, GitLab/Bitbucket (the forge interface leaves room), a mobile app.

---

## 2. High-level design

### 2.1 System context

```mermaid
flowchart LR
  subgraph Clients
    W[Web app<br/>app.shipwith.si]
    D[Mac app<br/>Electron shell]
    C[CLI / TUI]
    TS[Telegram · Slack]
  end
  subgraph Cloudflare["Cloudflare (our account)"]
    API[Worker: Hono API<br/>+ preview router]
    HUB[(AccountHub DO<br/>runner sockets · directory)]
    TASK[(SpecTask DO<br/>event log · outbox · alarms)]
    BOT[(BotAgent DO)]
    COMP[(Computer DO<br/>container)]
    D1[(D1: connections,<br/>roles, catalog cache)]
  end
  subgraph Mac["User's Mac"]
    R[Runner<br/>embedded in Mac app or CLI]
    CLIs[claude · codex · cursor-agent ·<br/>opencode · gemini · ollama]
    LH[localhost dev servers]
  end
  GH[GitHub App]
  APIs[Model APIs<br/>OpenRouter · Anthropic · OpenAI · Google…]

  W & D & C & TS -->|HTTPS / WS| API
  API --> HUB & TASK & BOT & COMP & D1
  R <-->|outbound WS, ticketed| HUB
  HUB <-->|jobs, events| TASK
  R -->|spawns, user's own login| CLIs
  D -->|WebContentsView| LH
  TASK -->|API-key calls| APIs
  TASK <-->|PRs, reviews, checks, webhooks| GH
  COMP -->|ports via preview origin| API
```

What changes from today:

- **`SpecTask` DO (new)**: one per spec task. It owns the task's event log, command receipts and an
  effect outbox, and its alarm is the effect worker. `CodingPipeline` moves out of `AccountHub`,
  which keeps runner sockets and the directory and forwards job traffic.
- **Connections (new)**: one row per *instance* of a driver (an account plus its config), replacing
  the `connectors` rows for model keys and the `ProviderId`/`DriverId` split.
- **Preview router (new)**: `*.preview.shipwith.si` routes to container ports or, later, through the
  runner.
- **Mac app (new)**: hosts the web UI, the runner and local previews.

### 2.2 The runtime layer (detail in 01)

```mermaid
flowchart TB
  subgraph Drivers["Driver = integration kind (code)"]
    direction LR
    A1[api: anthropic]
    A2[api: openai-compatible<br/>+ flavors]
    A3[api: openrouter]
    G1[agent: claude-code]
    G2[agent: codex]
    G3[agent: acp + flavors<br/>gemini · grok · goose…]
    G4[agent: opencode · cursor]
    S[agent: shipwith harness<br/>on any api connection]
  end
  subgraph Conns["Connection = driver + config + account (data, per user)"]
    C1["Claude Max · work<br/>(claude-code on MacBook)"]
    C2["ChatGPT Pro<br/>(codex on MacBook)"]
    C3["OpenRouter key"]
    C4["Anthropic key"]
  end
  subgraph Roles["Roles = ordered chains of connection+model"]
    R1[spec.writer]
    R2[spec.reviewers]
    R3[code.builder]
    R4[code.reviewers]
    R5[fast / background]
  end
  Drivers -->|create| Conns
  Conns --> Roles
  Roles -->|openSession → events| P[Pipeline · chat · routines]
```

Work is always routed by `connectionId`, never by vendor name. Two Claude accounts are two
connections of one driver. A role is a chain, so a run that hits a usage limit fails over to the
next link with a handoff (spec, diff, run digest) instead of stalling.

### 2.3 Spec-to-PR v2 (detail in 02)

```mermaid
stateDiagram-v2
  [*] --> drafting
  drafting --> council: draft ready
  council --> council: blocking findings → writer revises (≤3 rounds)
  council --> spec_approval: no blockers
  spec_approval --> preparing: human approves (or policy: auto)
  preparing --> implementing
  implementing --> verifying
  verifying --> implementing: checks fail (≤2)
  verifying --> pr_open
  pr_open --> ai_review
  ai_review --> implementing: blockers (≤3 rounds)
  ai_review --> human_review: clean + review guide
  human_review --> implementing: changes requested
  human_review --> merging: approved (or policy: auto-merge)
  merging --> deploying
  deploying --> monitoring
  monitoring --> settled: healthy window passes
  monitoring --> implementing: regression → fix task
  state "PR watch (CI, comments, conflicts)" as watch
  pr_open --> watch
  watch --> implementing: CI red / conflict / reviewer comment
```

### 2.4 Where things run

| Work | Subscription connection | API-key connection | Local model |
|---|---|---|---|
| Spec draft (reads repo) | Runner on the user's Mac (CLI in plan mode) | Runner or cloud Computer (shipwith harness) | Mac app only |
| Spec review | Runner (plan mode) | Server (`SpecTask` calls the API directly) | Mac app only |
| Build, verify | Runner, or cloud Computer for Claude with in-container sign-in | Runner or Computer | Mac app only |
| AI code review | Runner (plan mode, read-only worktree) | Server (diff + files from GitHub) | Mac app only |
| PR text, review guide | Any | Server | Mac app only |

The rule behind the subscription column comes from `../billing-inference-infra.md` §0: we never hold
or relay subscription credentials. The vendor's own CLI runs on the user's machine, signed in through
the vendor's own flow. That is why the Mac app matters: it makes "your machine" zero-setup.

---

## 3. Decisions

| # | Decision | Why | T3 reference |
|---|---|---|---|
| D1 | **Driver → Connection → Session** replaces `ProviderId` + `DriverId`. Two families: `api` (implements `LLM`) and `agent` (implements `AgentDriver`). The shipwith harness is an agent driver that runs on any `api` connection. | One mental model and one routing key. Fixes the OpenRouter hard-wiring in `drivers/shipwith.ts:189` and `do/coding.ts:316,438`. | `provider-core/src/server/driver.ts:35-116` |
| D2 | Keep driving **CLIs** (`claude -p`, `codex app-server`), not vendor SDKs that embed auth. | Stays inside the policy decided in `billing-inference-infra.md`. See open question O1. | T3 uses the Claude Agent SDK pointed at the user's binary |
| D3 | A **trimmed capability matrix** with a declared fallback per missing capability, plus generic **option descriptors** for model knobs (effort, fast, tier). | The UI renders knobs without per-provider code, and the pipeline asks capabilities instead of `if (driver === …)`. | `orchestrationV2.ts:254-389`, `contracts/src/model.ts` |
| D4 | A **model catalog** served by our Worker (bundled copy as fallback), replacing hand-kept lists in `apps/web/src/lib/models.ts` and the substring heuristics in `core/src/models.ts`. | New models and "update your CLI" advisories without a release. | `model-manifest.json`, `ModelCatalog.ts` |
| D5 | **Roles with fallback chains**, and automatic **failover on `usage_limit`** with a handoff. | Long spec-to-PR runs must not stall on a 5-hour window. T3 lacks this. | `failure.ts` (usage_limit + resetAt) |
| D6 | **`SpecTask` DO with an event log, command receipts and an outbox**; the DO alarm runs effects. | Idempotent retries, crash recovery and a complete audit trail. Per-task isolation instead of growing `AccountHub`. | `EventSink.commitCommand`, `EffectOutbox.ts` |
| D7 | **Spec council**: a writer plus 1-2 reviewers from other vendors, structured findings, max 3 rounds, open questions go to the human. | "Reviewed by the best models" with diversity that catches what one vendor misses. | T3's delegated review rounds |
| D8 | **AI code review posts a real GitHub review** (inline comments) and loops fixes; then a **review guide** for the human. | The human step becomes fast and focused on judgment. | `buildReviewGuidePrompt` |
| D9 | **PR watch** via GitHub App webhooks plus a 2-minute alarm fallback, using a pure `evaluatePrWatch` ported from T3. | Webhooks get missed; the pure function is easy to test. | `pullRequestWatch.ts` |
| D10 | **Preview origin** `*.preview.shipwith.si`, separate from the app origin, with a short-lived signed cookie per preview. | App tokens live in `localStorage`; previews run untrusted code. | T3 serves previews in isolated partitions |
| D11 | **Electron** for the Mac app (not Tauri). The window loads `app.shipwith.si`; the runner runs as a child with Electron as Node. | The runner is Node already; no second runtime to ship. T3 proved the recipe. | `apps/desktop` |
| D12 | Updates from **R2** (`dl.shipwith.si`) with electron-updater's generic provider. | Keeps the repo private and fits our stack. | T3 uses GitHub Releases |
| D13 | Tests follow T3's rule: **doubles only at true boundaries** (process, network, clock). Replay recorded transcripts through real code. | It's the only way to test subscription adapters in CI. | `docs/orchestration-v2/testing-strategy.md` |

### Open questions (need the user)

- **O1 Subscription policy.** Anthropic's Agent SDK terms say third-party products may not offer
  claude.ai login "unless previously approved". We drive the user's own unmodified `claude` binary
  on their own machine, which our earlier research judged allowed. Before marketing "use your Claude
  Max plan", ask Anthropic for written confirmation. Same for OpenAI on `codex app-server` (local
  only today).
- **O2 Apple Developer Program.** Signing and notarizing need an Apple Developer account ($99/yr),
  a Developer ID Application certificate and an App Store Connect API key, stored as GitHub secrets.
  Unsigned builds work for local testing.
- **O3 Wildcard preview domain.** `*.preview.shipwith.si` needs a wildcard DNS record and a Worker
  route on the zone (and an advanced certificate if the wildcard is two levels deep).
- **O4 Auto-merge default.** Proposed default: human merges; auto-merge is opt-in per project.

---

## 4. Phases and sessions

Each phase is one session with its own branch and PR. Phases in the same wave touch different files
and can run at the same time.

| Wave | Phase | Spec | Depends on | Main files |
|---|---|---|---|---|
| 1 | **P1 Runtime layer** | 01 | — | `packages/core/src/runtime/*`, `llm/*`, `adapters/*`, `apps/server/src/connections/*`, migration `0012` |
| 1 | **P4 Previews** | 04 | — | `apps/server/src/preview/*`, `do/computer.ts`, `computer/Dockerfile`, `components/preview/*` |
| 1 | **P5 Mac app** | 05 | — | `apps/desktop/*` (new), `apps/cli/src/runner.ts` (config via fd 3) |
| 1 | **P6 Test infrastructure** | 06 | — | vitest configs, `apps/server/test/*`, `apps/web/test/*`, `.github/workflows/ci.yml` |
| 2 | **P2 Connect-your-models UX** | 03 | P1 | `components/settings/models/*`, `components/chat/ModelPicker*`, onboarding |
| 2 | **P3 Pipeline v2** | 02 | P1 | `apps/server/src/do/spec-task.ts` (new), `packages/core/src/pipeline/*`, `components/coding/*` |
| 2 | **P7 More agent drivers** | 01 §6 | P1 | `adapters/drivers/{acp,opencode,cursor}.ts` |
| 3 | **P8 UI audit and polish** | 03 §8 | P2, P3 | across `apps/web` |

Every phase ends with: `pnpm typecheck && pnpm test`, its own tests from 06, a browser check of any
UI it touched, and a note in `tasks/todo.md`.
