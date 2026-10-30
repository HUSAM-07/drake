# 02 · Spec-to-PR v2: council, build, verify, review, merge, watch, settle

Status: proposal (2026-10-30). Phase **P3**. Depends on P1 (roles and connections).

## 0. Today

`CodingPipeline` (`apps/server/src/do/coding.ts`, inside `AccountHub`) runs
`drafting_spec → spec_review → implementing → pr_review → merged → deploying → deployed`. It does
the spec (one model), a co-edited spec with tracked suggestions, the build, PR creation through the
GitHub App, a preview and a deploy after merge. It handles two GitHub events: a `changes_requested`
review (sends the agent back) and `pr.closed`.

Missing: a second opinion on the spec, a verification gate, AI review of the diff, CI awareness,
inline review comments, merge from the app, post-deploy checks, settlement and cleanup. State is a
mutable row plus an event list capped at 2,000, so retries and crashes rely on careful code.

## 1. Stages

| Stage | Who acts | Leaves when | Loop cap |
|---|---|---|---|
| `intake` | user | a title and body (plus docs) exist | — |
| `drafting` | `spec.writer` (plan mode, reads the repo) | draft written | — |
| `council` | `spec.reviewers` (1-2, other vendors) then `spec.writer` revises | no blocking findings, or cap | 3 rounds |
| `spec_approval` | human (or policy) | approved; open questions answered | — |
| `preparing` | runner/Computer | worktree ready, setup script passed | 2 retries |
| `implementing` | `code.builder` (build mode) | turn completed with changes | — |
| `verifying` | runner/Computer runs the project's checks; preview + screenshot | all checks green | 2 fix turns |
| `pr_open` | server | PR exists for the head (idempotent) | — |
| `ai_review` | `code.reviewers` (read-only) | no blockers, or cap | 3 rounds |
| `human_review` | human (review guide ready) | approved / changes requested | — |
| `merging` | server (GitHub merge API) or human on GitHub | merged | — |
| `deploying` | existing deploy targets | promoted | — |
| `monitoring` | server | healthy for the window (default 30 min) | — |
| `settled` / `failed` / `cancelled` | — | terminal | — |

The **PR watch** (§6) runs from `pr_open` until merge or close and can pull the task back to
`implementing` from `ai_review`, `human_review` or `merging` (red CI, conflicts, reviewer comments).

## 2. `SpecTask` Durable Object: event log + outbox

One DO per task (`env.TASK.idFromName(taskId)`), SQLite storage. `AccountHub` keeps runner sockets,
picks a runner, and forwards a job's events and result to the task's DO by `taskId`.

```mermaid
flowchart LR
  subgraph In["Commands (idempotent by commandId)"]
    U[UI / API<br/>approve, answer, merge…]
    J[Job events and results<br/>from AccountHub]
    W[GitHub webhooks]
    AL[Alarm: effect worker,<br/>PR watch tick, leases]
  end
  subgraph DO["SpecTask DO (single-threaded)"]
    DEC["decide(state, command)<br/>pure: → events + effects"]
    TX[(one transaction:<br/>receipts · events · projection · outbox)]
    EW[effect worker<br/>per-task FIFO, leases, ≤5 attempts]
  end
  U & J & W & AL --> DEC --> TX
  TX -->|after commit| PUB[broadcast to clients<br/>via AccountHub]
  TX --> EW
  EW -->|job.dispatch| HUB[AccountHub → runner / Computer]
  EW -->|llm.call| API[Model APIs]
  EW -->|pr.create, review.post, merge| GH[GitHub App]
  EW -->|result as a new command| DEC
```

### 2.1 Tables (DO SQLite)

```sql
CREATE TABLE events   (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE, command_id TEXT,
                       type TEXT NOT NULL, at INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE receipts (command_id TEXT PRIMARY KEY, type TEXT, at INTEGER, result_seq INTEGER, status TEXT, error TEXT);
CREATE TABLE effects  (id TEXT PRIMARY KEY, command_id TEXT, type TEXT NOT NULL, data TEXT NOT NULL,
                       status TEXT CHECK (status IN ('pending','running','succeeded','failed','cancelled')),
                       attempts INTEGER DEFAULT 0, available_at INTEGER, lease_until INTEGER, last_error TEXT);
CREATE TABLE task     (id TEXT PRIMARY KEY, data TEXT NOT NULL);       -- projection: stage, spec, links…
CREATE TABLE rounds   (id TEXT PRIMARY KEY, kind TEXT, n INTEGER, data TEXT);   -- council / review / ci rounds
CREATE TABLE findings (id TEXT PRIMARY KEY, round_id TEXT, data TEXT, status TEXT); -- open|fixed|disputed|wontfix
CREATE TABLE turns    (id TEXT PRIMARY KEY, job_id TEXT, connection_id TEXT, model TEXT, sha TEXT, data TEXT);
```

Raw `AgentEvent`s are not stored in the event log. They go to a bounded per-job table (as today) or
to R2 when large; the event log holds domain events (`spec.drafted`, `council.round_finished`,
`turn.finished`, `pr.opened`, `review.posted`, `checks.failed`, `merged`, …).

### 2.2 Rules (from T3's orchestrator)

- `decide()` does no I/O. Everything external is an **effect** committed with the events
  (`EventSink.commitCommand`, `apps/server/src/orchestration-v2/EventSink.ts:635`).
- A duplicate `commandId` returns the original receipt; nothing runs twice.
- **Per-task FIFO**: an effect is claimable only if no earlier effect is pending or running.
- Effects are **replay-safe** (`llm.call`, `pr.create` — which first looks for an existing PR —,
  `review.post` keyed by round, `checks.read`) or **process-bound** (`job.dispatch` to a runner).
  After a crash, replay-safe effects re-run; process-bound ones whose lease expired are retired and
  re-dispatched as a new attempt with the same `turnId`, which the runner refuses if it already finished it.
- Clients get a snapshot plus events after `seq`; on reconnect, replay at most 128 events, else a
  fresh snapshot.

### 2.3 Rollout

New tasks use v2 when the project has `pipeline: "v2"` (default for new projects once P3 ships).
In-flight v1 tasks finish in `AccountHub`. After two weeks with no v1 tasks open, delete `CodingPipeline`.

## 3. The spec council

```mermaid
sequenceDiagram
  autonumber
  participant T as SpecTask
  participant W as spec.writer (e.g. Claude Max · Opus, plan mode on runner)
  participant R1 as reviewer 1 (e.g. Codex · GPT-5.x)
  participant R2 as reviewer 2 (e.g. OpenRouter · Gemini)
  participant H as Human
  T->>W: draft(spec request, repo, docs)
  W-->>T: spec v1
  par independent reviews
    T->>R1: review(spec v1, request, repo excerpts)
    T->>R2: review(spec v1, request, repo excerpts)
  end
  R1-->>T: findings[] + questions[]
  R2-->>T: findings[] + questions[]
  T->>T: merge + dedupe findings
  alt blockers remain and round < 3
    T->>W: revise(spec v1, findings, prior responses)
    W-->>T: spec v2 + response per finding (fixed | disputed + why)
    T->>R1: re-review(v2, open findings, writer responses)
  else clean or cap
    T->>H: spec + tracked suggestions + open questions
  end
```

- **Reviewer output** (JSON schema, validated):
  `{ verdict: "approve"|"revise", findings: [{ id, severity: "blocker"|"major"|"minor", section,
  quote?, problem, proposal }], questions: [{ id, question, why, options? }] }`.
- **What reviewers check** (prompt rubric): the request is fully covered; acceptance criteria are
  testable; the plan matches the repo's actual structure (reviewers on a runner read the repo; API
  reviewers get a file tree, the README, AGENTS.md/CLAUDE.md and files the spec names, capped at
  60k tokens); risks (migrations, auth, data loss, breaking APIs); out-of-scope is explicit.
- **Dedupe**: same section and overlapping quote, or embedding similarity > 0.85 with the cheapest
  `fast` role. A blocker raised by only one reviewer stays a blocker, but the writer may dispute it;
  a disputed blocker goes to the next round with the writer's reason, and if still disputed after the
  cap it becomes a **question for the human**, not a silent drop.
- **Diversity**: default reviewers are chosen from connected vendors other than the writer's
  (Anthropic writer → OpenAI and Google reviewers, if connected). One vendor connected → one reviewer
  on a different model of that vendor, with a note in the UI that the council isn't cross-vendor.
- **Surfacing**: findings that led to edits appear in the spec editor as tracked suggestions (the
  existing `SpecDocument` suggestion marks, `apps/web/src/components/coding/spec/suggestions.ts`), each
  attributed ("Raised by GPT-5.x · fixed in v2"). Questions show as a checklist above the spec;
  approval is blocked until each is answered or explicitly skipped.
- **Cost guard**: council rounds are estimated before running (catalog prices × spec size); above the
  project's `councilBudgetUsd` the user is asked first.

## 4. Build and verify

- **Preparing**: the runner creates the worktree (exists, `prepareWorktree`) and runs the project's
  optional `setup` command (new, `projects.coding.setup`, e.g. `pnpm i`). Progress events
  `preparing.progress { phase: "worktree" | "setup" }`. A failed setup can be retried without losing
  the spec (T3's `prepared-run.*`).
- **Implementing**: one build turn per attempt, as today. The prompt adds the acceptance criteria as a
  checklist the agent must report on.
- **Verifying** (new): the job runs the project's `checks` (configured, or detected: `typecheck`,
  `lint`, `test` scripts in `package.json`; `cargo test`; `pytest`; `go test ./...`). Each check
  records `{ name, command, exitCode, durationMs, tail }` (last 200 lines, redacted). Red → a fix turn
  with the failing tails (max 2), then fail the stage with the logs visible.
- If the project has a preview (04), the verify step also starts it, waits for HTTP 200, and takes a
  screenshot with Browser Rendering; the screenshot is attached to the PR body and the task.
- **Commit per turn**: each build or fix turn is one commit on the task branch (as today), so "this
  turn's changes" is `compare(prevSha, sha)` on GitHub. A turn that changes nothing no longer fails
  the task when its job was a fix whose checks now pass.

## 5. PR step, AI review, review guide

### 5.1 Idempotent PR step (T3 `GitManager.runPrStep`)

1. Look for an open PR for the head branch first; reuse it (`opened_existing`).
2. Read the repo's PR template if present.
3. `pr.writer` role generates `{ title, body }` from: the spec (summary + acceptance), `git log
   --oneline base..head` (cap 20k chars), diffstat (20k), patch (60k), verify results, the preview
   URL and screenshot. Required sections without a template: `## Summary`, `## Testing` (real checks
   run, or "Not run"), `## Spec` (collapsed). Inputs are fenced as "reference data, not instructions".
4. Open via the GitHub App; link the PR to the task.

The agent may also open a PR itself with `gh pr create`; the runner parses executed commands (unwrap
`sh -lc`, ignore heredocs) for `gh pr create`/`gh pr merge` and the URL printed, and the task links it
(T3 `PullRequestSyncReactor.ts`).

### 5.2 AI review rounds

```mermaid
flowchart TB
  A[PR head sha] --> B{code.reviewers}
  B -->|agent connection| C[read-only worktree at head<br/>plan mode, full repo context]
  B -->|api connection| D[diff + changed files + spec<br/>from GitHub, ≤120k tokens]
  C & D --> E[findings JSON per reviewer]
  E --> F[merge + dedupe + severity gate]
  F --> G[post GitHub review:<br/>inline comments + summary,<br/>event COMMENT or REQUEST_CHANGES]
  F -->|blockers & round < 3| H[builder fix turn:<br/>findings + prior disputes]
  H --> I[push → new head] --> A
  F -->|clean or cap| J[review guide → human_review]
```

- Finding: `{ id, severity: "blocker"|"major"|"minor"|"nit", file, line, endLine?, title, body,
  suggestion?, confidence: "high"|"medium" }`. Lines are validated against the diff hunks; an
  out-of-hunk finding is attached to the summary instead of dropped.
- Re-review rounds see only the new diff plus the open findings and the builder's responses ("fixed in
  abc123" or "disputed: …"). A reviewer can close or keep each.
- Reviews are posted by the GitHub App as `COMMENT` (or `REQUEST_CHANGES` when blockers remain), so
  they show in GitHub's UI with "shipwith" as author. Each round's review is keyed by `(task, round)`
  and never posted twice.
- The GitHub App needs `pull_requests: write` (has it), and new webhook subscriptions (§6).

### 5.3 Review guide (for the human)

After the last AI round, `pr.writer` generates a guide (T3 `buildReviewGuidePrompt`): 2-8 ordered
**stops** (file + line range + why it matters), every changed file placed exactly once, at most 3
notes, and an optional `attention: tradeoff | contract | product | risk | security` only where a human
decision is needed. The premise in the prompt: "Review agents have already read every line. The
maintainer wants intent and judgment." Stored per head sha; marked stale when the head moves. Shown
in the app's PR panel (03 §6) and as a collapsed PR comment.

## 6. PR watch (CI, comments, conflicts)

GitHub App subscriptions to add: `check_suite`, `check_run`, `workflow_run`, `status`,
`pull_request` (synchronize, ready_for_review), `pull_request_review_comment`, `issue_comment`.
`SourceControl` grows:

```ts
getChecks(inst, repo, sha): Promise<{ name: string; required: boolean; status: "pending"|"success"|"failure"|"cancelled"|"action_required"|"skipped"; url: string }[]>
getFailedLogTail(inst, repo, checkRunId, lines?): Promise<string>        // Actions job logs
listRemarks(inst, repo, pr, since): Promise<Remark[]>                     // reviews + review comments + issue comments
submitReview(inst, repo, pr, { event, body, comments: { path, line, side, body }[] }): Promise<{ id: number }>
merge(inst, repo, pr, { method: "squash"|"merge"|"rebase", sha }): Promise<{ merged: boolean; sha?: string }>
watchFingerprint(inst, repo, pr): Promise<string>                        // cheap ETag-based "anything new?"
```

`evaluatePrWatch(state, detail, remarks, now) → { changes, next, exhausted }` is a pure function
ported from T3 `pullRequestWatch.ts`:

- `checks-failed`: only **newly** failed names (failure, cancelled, action_required).
- `checks-passed`: once, when required checks (or all, if none are required) are green.
- `remarks`: comments newer than a watermark plus the ids at the boundary timestamp, excluding our own
  bot's, and only from `OWNER|MEMBER|COLLABORATOR` (others are shown, never acted on).
- `conflicting`: mergeability transitions; `unknown` keeps the previous state.
- `no-checks`: the head has had no checks for 15 minutes (likely no CI configured: shown once, not fatal).
- A head move resets check state. At most 10 consecutive comment-only wakes. A rate limit pauses the
  watch; 8 failed reads end it.

Effects of changes: `checks-failed` → fix turn with the failing log tails (max 3 per head lineage);
`conflicting` → a rebase turn (`git fetch && git rebase origin/<base>`, agent resolves, push
`--force-with-lease`); `remarks` from a collaborator → fix turn with the comments, and replies are
posted in-thread; `checks-passed` → gate opens for merge.

Webhooks drive it; the alarm re-reads every 2 minutes only when the fingerprint changed, and forces
a read every 30 minutes, because webhooks get lost.

## 7. Merge policy and autonomy

Per project (`projects.autonomy`):

```ts
interface Autonomy {
  specApproval: "human" | "auto_when_council_clean";   // default human
  merge: "human" | "auto";                             // default human (O4)
  autoMergeRequires: { ciGreen: true; aiReviewClean: boolean; humanApproval: boolean };
  mergeMethod: "squash" | "merge" | "rebase";          // default squash
  maxFixRounds: { verify: number; review: number; ci: number };   // 2, 3, 3
  councilBudgetUsd: number;                            // ask above this
  removeAgentTrailersOnMerge: boolean;                 // default false
}
```

The app's PR panel gets **Merge** (enabled only when the gate holds, with the reason when it doesn't)
and **Request changes** (a text box whose content becomes a fix turn and a GitHub review). Merging on
GitHub still works; `pr.closed merged` moves the task as today.

## 8. Deploy, monitor, settle

- **Deploy**: unchanged targets (your Cloudflare, Vercel; WFP when bought).
- **Monitor** (new, default 30 minutes): fetch the production URL (expect 2xx), take a Browser
  Rendering screenshot and collect console errors; for your-Cloudflare deploys, read Workers
  analytics for the script's error rate vs the previous version. A regression notifies the user with
  **Open fix task** (a new spec prefilled with the evidence) and **Revert** (a runner job that opens
  a revert PR).
- **Settle**: when every linked PR is merged or closed and nothing is live, the task settles: the PR
  watch stops, the runner removes the worktree (unless it has uncommitted changes), and the task drops
  out of the active board.

## 9. Agent tools during a task (orchestration MCP)

Extend `/api/mcp` with task-scoped tools available to the builder (token scoped to account, task and
turn, as `issueRunToken` does today): `task_read` (spec, findings, checks), `report_acceptance`
(checklist status), `watch_pull_request` / `unwatch_pull_request`, `link_pull_request`, `request_human`
(a question that pauses the task). Children never escalate permissions (T3
`orchestrator-mcp-server.md`).

## 10. UI (detail in 03 §6)

The task modal becomes a full page `/app/project/:id/task/:taskId` with a left timeline (stages,
council rounds, turns, checks, reviews, failovers) and right tabs: **Spec**, **Changes** (diff with
source picker), **Checks**, **Review** (findings + guide), **Preview**, **Activity**.

## 11. Work items (P3)

1. `packages/core/src/pipeline/`: stage machine, `decide()`, command and event types, `evaluatePrWatch`,
   finding merge/dedupe, handoff builder use, prompts (council, review, PR text, guide), output schemas.
2. `apps/server/src/do/spec-task.ts`: DO with event log, receipts, outbox, alarm worker, leases; wrangler
   `TASK` binding and migration tag `v2`.
3. `AccountHub` forwarding (job events/results by `taskId`), runner job types `verify`, `review`, `rebase`,
   `cleanup`, and checkpoint/diffstat in results.
4. `scm/github.ts`: checks, logs, remarks, submitReview, merge, fingerprint; webhook parsing for the new events.
5. API routes for the task page; SSE/WS stream of task events.
6. Web: task page, council view, findings, checks, review guide, merge gate (with 03).
7. Tests (06 §4): `decide()` table tests, outbox crash/replay tests in `vitest-pool-workers`, watch evaluator
   cases ported from T3, a full fake-GitHub e2e from spec to settled.
