# 01 · Runtime layer: drivers, connections, capabilities, catalog, roles

Status: proposal (2026-10-30). Phase **P1** (and P7 for new drivers).

## 0. Today, and what's wrong with it

| Concept | Where | Problem |
|---|---|---|
| `ProviderId` (`openrouter, anthropic, openai, xai, litellm, claude-code`) | `core/src/types.ts:49`, `llm/providers.ts` | Chat only. One subscription provider. A bot has one `provider`, so one account per vendor. |
| `DriverId` (`claude-code, codex, shipwith`) | `core/src/adapters/agent.ts:10` | Coding only. Separate from `ProviderId`; Codex can code but not chat. |
| `shipwith` driver | `adapters/drivers/shipwith.ts:189` | `new OpenRouter(...)` hard-wired. Anthropic/OpenAI/xAI/LiteLLM keys can't power coding. |
| Spec quick edit | `apps/server/src/do/coding.ts:316,438` | `resolveOpenRouterKey` only. |
| Keys | D1 `connectors` rows `openrouter`, `llm:<provider>` | One per vendor per account. No status cache, no usage. |
| Models | `apps/web/src/lib/models.ts` (`RECOMMENDED`, `DIRECT`), `core/src/models.ts` (`contextWindow` by substring) | Hand-kept, already stale (`DEFAULT_MODEL` is still `anthropic/claude-sonnet-4.5`). |
| Runner probe | `runner-protocol.ts:22` `DRIVERS` allowlist | Adding a driver means a protocol bump, a core change and a CLI release. |
| `LLM.chat` | `llm/base.ts` | Request/response only; no streaming. |

What's good and stays: the `AgentDriver` / `AgentSession` / `AgentEvent` shape in
`adapters/agent.ts` was already modelled on T3's ProviderAdapterV2 (upserts, not deltas), the
`ProcessHost` abstraction, the runner security model, the AES-GCM key storage, and validating a key
by listing models before saving it.

## 1. The model: Driver → Connection → Session

```mermaid
classDiagram
  class Driver {
    id: DriverId
    family: "api" | "agent"
    label, vendor, docsUrl
    configSchema
    capabilities: Capabilities
    hosts: HostKind[]
    probe(conn, host) ConnectionStatus
    auth? AuthFlowSpec
  }
  class ApiDriver {
    createLLM(conn, creds) LLM
    listModels(conn, creds) Model[]
    readUsage?(conn, creds) UsageLimits
  }
  class AgentDriver {
    openSession(opts) AgentSession
    listModels?(conn, host) Model[]
  }
  class Connection {
    id: con_xxx
    accountId
    driverId
    label, color
    host: cloud | runner:id | any
    config (encrypted secrets)
    continuationKey
    status: ConnectionStatus (cached)
  }
  class AgentSession {
    sessionId
    runTurn(input) AsyncIterable~AgentEvent~
    respond(requestId, decision)
    interrupt()
    close()
  }
  Driver <|-- ApiDriver
  Driver <|-- AgentDriver
  Driver "1" --> "*" Connection : instances
  AgentDriver --> AgentSession
```

- **Driver**: code. One per integration kind. Registered in a single `DriverRegistry` (extend the
  existing one in `adapters/agent.ts`) that holds both families.
- **Connection**: data. One per account and config. Created by the user, routed by `connectionId`.
  Mirrors T3's `ProviderInstance` (`provider-core/src/server/driver.ts:35-78`) and its rule that two
  instances share no mutable state.
- **Session**: one live conversation on a connection. API connections get a session through the
  shipwith harness driver; agent connections open their CLI.

### 1.1 Driver catalogue for this phase

| Driver id | Family | Transport | Auth | Hosts | Status |
|---|---|---|---|---|---|
| `anthropic` | api | Messages API (`llm/anthropic.ts`) | API key | server, runner, computer | exists |
| `openrouter` | api | OpenAI-compatible + attribution (`llm/openrouter.ts`) | OAuth PKCE or key | all | exists |
| `openai-compatible` | api | `llm/openai-compatible.ts` with **flavors** | API key (+ base URL) | all | generalise existing |
| ↳ flavors | | `openai`, `xai`, `google` (Gemini OpenAI endpoint), `groq`, `deepseek`, `mistral`, `together`, `fireworks`, `cerebras`, `litellm`, `custom` | | | 4 exist, 7 new |
| `ollama` / `lmstudio` | api | OpenAI-compatible on `localhost` | none | runner (Mac app) only | new |
| `claude-code` | agent | `claude -p --output-format stream-json` | user's Claude login | runner, computer | exists |
| `codex` | agent | `codex app-server` JSON-RPC | user's ChatGPT login | runner | exists |
| `shipwith` | agent | our tool loop on **any api connection** | that connection | runner, computer | fix hard-wire |
| `acp` + flavors | agent | Agent Client Protocol over stdio | agent's own `authenticate` methods | runner | new (P7) |
| ↳ flavors | | `gemini` (`gemini --experimental-acp`), `grok`, `goose`, `qwen`, custom command | | | |
| `opencode` | agent | `opencode serve` HTTP + SSE | OpenCode's own auth | runner | new (P7) |
| `cursor` | agent | `cursor-agent --print --output-format stream-json` | `cursor-agent login` | runner | new (P7) |

Flavors follow T3's ACP rule: "Never add agent-id checks to the generic adapter." A flavor is a
plain object of overrides (`provider-acp/src/server/adapter.ts:220-379`, Grok's is about 120 lines).
For `openai-compatible` a flavor is `{ id, label, baseUrl, keyUrl, modelsPath?, filterModels?,
quirks: { dropsTemperatureFor?, maxTokensField?, reasoningField? } }`.

## 2. Types (`packages/core/src/runtime/`)

New folder; `adapters/agent.ts`, `llm/base.ts` and `llm/providers.ts` re-export from it during the
migration so imports keep working.

```ts
// runtime/types.ts
export type DriverFamily = "api" | "agent";
export type HostKind = "server" | "runner" | "computer";
export type AuthState = "authenticated" | "unauthenticated" | "unknown";   // never guess "signed in"

export interface ConnectionStatus {
  checkedAt: number;
  installed: boolean | null;          // agent drivers: CLI found on PATH; api drivers: null
  version: string | null;
  auth: AuthState;
  account?: { email?: string; plan?: string; org?: string } | null;  // shown redacted by default
  advisory?: { kind: "update" | "limited" | "unsupported" | "broken"; message: string; command?: string } | null;
  usage?: UsageLimits | null;
  models?: number;                    // count only; the list is served separately
  error?: { reason: FailureReason; message: string } | null;  // redacted
}

export interface UsageLimits {
  checkedAt: number;
  windows: { id: string; kind: "session" | "weekly" | "monthly" | "budget" | "other"; label: string;
             usedPercent: number; resetsAt?: number }[];
  unavailable?: { reason: "unsupported" | "probeFailed"; message?: string };
}

export type FailureReason =
  | "usage_limit" | "unauthenticated" | "provider_error" | "transport_error"
  | "permission_error" | "validation_error" | "not_installed" | "unknown";

export interface RunFailure { reason: FailureReason; message: string; resetAt?: number; retryable: boolean }
```

Every error message passes through `redact()` before it's stored or sent: strip URLs with query
strings, `Bearer …`, `*_token=`, `sk-…`, `sk-ant-…`, `AIza…` (T3 `provider-core/src/server/failure.ts:188-205`).

### 2.1 Capabilities (trimmed from T3's 12 groups to 6)

```ts
export interface Capabilities {
  turns:     { interrupt: boolean; steer: "native" | "restart" | "none"; queue: boolean };
  sessions:  { resume: boolean; modelSwitchInSession: boolean; fork: boolean };
  approvals: { structured: boolean; modes: RuntimeMode[] };          // modes the agent enforces natively
  planning:  { planMode: boolean; emitsPlan: boolean; questions: boolean };
  context:   { systemPrompt: "append" | "replace" | "none"; mcpTools: boolean; images: boolean };
  streaming: { text: boolean; reasoning: boolean; toolOutput: boolean };
}
export type RuntimeMode = "plan" | "ask" | "auto-edits" | "auto" | "full";
```

Each missing capability has one declared fallback, implemented once in the pipeline, never per driver:

| Missing | Fallback |
|---|---|
| `turns.steer` | interrupt, then a new turn with the note prepended (`restart`); else queue |
| `sessions.resume` | new session with a handoff (§5) |
| `approvals.structured` | run under the most restrictive supported `mode`; no approval UI |
| `planning.planMode` | read-only prompt contract plus a host that denies writes (runner `denyWrites`) |
| `context.mcpTools` | the agent can't call shipwith tools; chat-on-plan is unavailable for it |
| `context.images` | attachments become file paths in the prompt |

Rule copied from T3: **a capability declared on that fails at runtime is a bug**, enforced by the
contract suite (06 §3). And: **never fake a permission mode by auto-answering approvals in
shipwith** when the agent can enforce it natively (T3 `RuntimePolicy.ts`). Today the Codex driver
auto-accepts in build mode; that stays only because `approvals: "auto"` runs inside a disposable
worktree, and it moves behind the `auto` mode explicitly.

### 2.2 Model option descriptors

```ts
export type OptionDescriptor =
  | { id: string; kind: "select"; label: string; options: { id: string; label: string; default?: boolean }[];
      promptInjected?: string[] }        // values applied by rewriting the prompt (e.g. "ultrathink")
  | { id: string; kind: "boolean"; label: string; default: boolean };

export interface Model {
  id: string;                    // what we send to the driver; never the sentinel "default"
  label: string;
  vendor: string;                // anthropic, openai, google…
  tier: "frontier" | "strong" | "fast";
  contextWindow?: number;
  vision?: boolean;
  options?: OptionDescriptor[];  // effort, fastMode, serviceTier…
  status?: "current" | "legacy" | "update_required";
  minCliVersion?: string;
  price?: { inPerM: number; outPerM: number; cachedInPerM?: number };  // API-equivalent, for estimates
}
export interface ModelSelection { connectionId: string; model: string; options?: { id: string; value: string | boolean }[] }
```

The UI renders descriptors generically (03 §5). Mapping to the wire is the driver's job: Claude
Code `effort` → `--effort` (or settings), Codex `reasoningEffort` → `turn/start.effort`,
OpenAI-compatible `reasoning.effort`, Anthropic `thinking.budget_tokens` via the existing `effort`
field in `ChatRequest`.

## 3. Connections: storage and API

### 3.1 D1 migration `0012_connections.sql`

```sql
CREATE TABLE connections (
  id          TEXT PRIMARY KEY,            -- con_ + 10 Crockford base32
  account_id  TEXT NOT NULL REFERENCES accounts(id),
  driver      TEXT NOT NULL,               -- 'anthropic' | 'openai-compatible' | 'claude-code' …
  flavor      TEXT,                        -- 'groq' | 'gemini' | NULL
  label       TEXT NOT NULL,               -- "Claude · work"
  color       TEXT,                        -- accent token name, not a hex (design guard)
  host        TEXT NOT NULL DEFAULT 'any', -- 'server' | 'computer' | 'runner:<id>' | 'runner:*' | 'any'
  config_enc  TEXT,                        -- AES-GCM JSON: { apiKey?, baseUrl?, env?, binaryPath? }
  public      TEXT NOT NULL DEFAULT '{}',  -- { last4, host, source }
  status      TEXT,                        -- cached ConnectionStatus JSON
  continuation_key TEXT,                   -- which connections can resume each other's sessions
  disabled    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX connections_account ON connections(account_id);

CREATE TABLE roles (
  account_id  TEXT NOT NULL,
  project_id  TEXT,                        -- NULL = account default
  role        TEXT NOT NULL,               -- 'spec.writer' | 'spec.reviewers' | 'code.builder' | …
  chain       TEXT NOT NULL,               -- JSON: ModelSelection[] in fallback order
  policy      TEXT NOT NULL DEFAULT '{}',  -- { onUsageLimit: 'failover'|'wait', maxWaitMin }
  PRIMARY KEY (account_id, project_id, role)
);

ALTER TABLE bots ADD COLUMN model_selection TEXT;      -- ModelSelection JSON; supersedes provider+model
ALTER TABLE projects ADD COLUMN autonomy TEXT;         -- 02 §7
```

Backfill in the same migration script (a one-off `scripts/backfill-connections.mjs`, because the
keys must be decrypted and re-encrypted under a new AAD): every `connectors` row `openrouter` or
`llm:<p>` becomes one connection. Each account with a runner that reported `claude-code` or `codex`
gets an agent connection with `host = runner:*`. `bots.provider` + `bots.model` become
`model_selection`. The old columns stay readable for one release, then are dropped.

### 3.2 Server modules (`apps/server/src/connections/`)

| File | Responsibility |
|---|---|
| `store.ts` | CRUD, encryption (reuse `crypto.ts`), `public` metadata, status cache writes |
| `resolve.ts` | `resolveLLM(connectionId)`, `resolveRole(account, project, role)`, the failover iterator |
| `probe.ts` | API connections: list models (doubles as the key check, as today), read usage where the vendor exposes it (OpenRouter `GET /key`). Agent connections: ask the runner (§4). |
| `catalog.ts` | Model catalog service (§6) |
| `auth-flow.ts` | Server side of the sign-in flow state machine (§7) |
| `routes.ts` | The HTTP API below |

Replaces `connectors/llm.ts` and the model-key part of `connectors/openrouter.ts` (OAuth exchange
stays, it just writes a connection).

### 3.3 API

```
GET    /api/connections                       → { connections: ConnectionView[] }   (no secrets)
POST   /api/connections                       { driver, flavor?, label, host?, config } → validates, saves
PATCH  /api/connections/:id                   { label?, color?, disabled?, config? }
DELETE /api/connections/:id                   (refuses while a role chain references it; returns the roles)
POST   /api/connections/:id/check             → fresh ConnectionStatus
GET    /api/connections/:id/models            → Model[] (catalog-merged; private cache 1 h)
POST   /api/connections/:id/auth              { method? } → AuthFlow           (§7)
POST   /api/connections/:id/auth/:flow        { action: 'complete'|'respond'|'cancel', payload? }
GET    /api/connections/:id/auth/:flow/events → SSE of AuthFlow updates
GET    /api/roles?project=                     → effective roles with source (account | project | default)
PUT    /api/roles/:role?project=               { chain, policy }
GET    /api/catalog                            → the model catalog (public, CDN cached 10 min)
```

`/api/providers*` and `/api/keys/*` keep working for one release as thin adapters over connections,
so the CLI 0.3.0 and the current web build don't break during rollout.

## 4. Runner protocol v4: driver status from the user's machine

Today the runner sends `hello { drivers: [{ id, status }] }` once, and `DRIVERS` is a hard-coded
allowlist. v4:

- `hello.drivers` becomes `hello.agents: AgentProbe[]`, where the id is any string matching
  `/^[a-z][a-z0-9-]{1,31}(:[a-z0-9-]{1,31})?$/` (driver plus optional flavor). The server accepts
  unknown ids and shows them as "unsupported by this server version" instead of dropping the socket.
  New drivers then need a CLI release, not a protocol bump.
- `AgentProbe = { id, installed, version, auth: AuthState, account?, usage?: UsageLimits, models?: Model[] }`.
- New message `status { agents }`, sent on change and at most every 60 s, and on demand when the
  server sends `probe { ids? }` (the "Refresh" button).
- Probes must have **no side effects** (T3 `docs/internals/providers.md`: "Setup must not happen as a
  health-check side effect"):
  - Claude Code: `claude --version`, `claude auth status` (both exist in today's probe). Usage windows are read from
    the `rate_limit_event`s the CLI emits during real turns and cached; the probe never starts a turn.
  - Codex: `codex app-server` → `initialize`, `account/read`, `model/list`, `account/rateLimits/read`, exit.
  - ACP agents: `initialize` only. Never `authenticate` or `session/new`.
  - OpenCode: `opencode --version`, then `GET /config/providers` on a short-lived `serve`.
  - Cursor: `cursor-agent --version`, `cursor-agent status`.
  - Ollama/LM Studio: `GET http://127.0.0.1:11434/api/tags` / `:1234/v1/models`.
- `MIN_RUNNER_PROTOCOL` stays 2. A v3 runner is mapped server-side.

PATH: the runner inherits the user's shell PATH from a terminal, but the Mac app doesn't (05 §4).
Each agent connection may set `config.binaryPath` to override discovery.

## 5. Failures, usage limits, failover and handoff

```mermaid
sequenceDiagram
  autonumber
  participant P as SpecTask (pipeline)
  participant R as resolveRole("code.builder")
  participant A as Connection A (Claude Max)
  participant B as Connection B (OpenRouter · Sonnet)
  P->>R: next link
  R-->>P: A + sonnet
  P->>A: runTurn(build)
  A-->>P: turn.terminal failed {reason: usage_limit, resetAt: 15:40}
  P->>P: record failure on link A (until 15:40)
  alt policy.onUsageLimit = failover
    P->>R: next link (skip A until resetAt)
    R-->>P: B + anthropic/claude-sonnet-5.5
    P->>P: build handoff (spec, acceptance, diff vs base, run digest)
    P->>B: runTurn(build, handoff)
    B-->>P: completed
  else policy = wait (≤ maxWaitMin)
    P->>P: alarm at resetAt, then retry A
  end
```

- Drivers map vendor errors to `FailureReason`. `usage_limit` carries `resetAt` when the vendor says
  (Claude's "resets 3:40pm", Codex `rateLimits`, HTTP 429 `retry-after`, OpenRouter 402).
- `resolveRole` is an iterator over the chain that skips disabled connections, unauthenticated ones,
  ones whose host is offline, and links in a usage-limit cooldown.
- **Handoff** is deterministic, never an LLM summary by default (T3
  `ContextHandoffService.ts`): the spec, the acceptance criteria, `git diff --stat` and the last 2
  turns' messages and commands, capped at 16k tokens. Rows are compacted to 240 characters. The
  user's newest instruction is never truncated; if it doesn't fit, the handoff fails loudly.
- Failover is recorded as an event, shown in the task timeline ("Claude Max hit its 5-hour limit
  (resets 3:40pm). Continued on OpenRouter · Sonnet."), and the run's cost estimate switches pricing.

## 6. Model catalog

`apps/server/src/connections/catalog.json` is bundled; the live copy lives in R2
(`catalog/v1.json`) and is edited by a script, not by hand in production. Shape (adapted from T3's
`model-manifest.json`):

```jsonc
{
  "version": 1, "updatedAt": "2026-10-30T00:00:00Z",
  "profiles": {
    "claude-effort": { "options": [{ "id": "effort", "kind": "select", "label": "Effort",
                       "options": [{"id":"low"},{"id":"medium","default":true},{"id":"high"},{"id":"max"}] }] }
  },
  "drivers": {
    "claude-code": {
      "compat": [{ "range": ">=2.1.0", "status": "supported" }, { "range": "<2.0.0", "status": "unsupported",
                   "message": "Update Claude Code", "command": "claude update" }],
      "models": [{ "id": "opus", "label": "Opus 5.5", "vendor": "anthropic", "tier": "frontier",
                   "profile": "claude-effort", "contextWindow": 1000000, "vision": true }]
    },
    "anthropic": { "models": [{ "id": "claude-opus-5-5", "...": "..." }] }
  }
}
```

- Live-listed models (OpenRouter, OpenAI-compatible, Codex `model/list`, ACP) are **merged** with the
  catalog: the catalog adds tier, label, options, price and status; unknown live models get defaults
  and `tier` from a heuristic, and stay selectable.
- Precedence: newer `updatedAt` wins; a remote copy must pass schema validation before it replaces
  the cache; failures keep the last good copy (T3 `ModelManifest.ts`).
- `minCliVersion` lets us announce a model before the user's CLI supports it: it shows as "Update
  Claude Code to use this model" with the command.
- Replaces `RECOMMENDED`/`DIRECT` in `apps/web/src/lib/models.ts`, `contextWindow()` in
  `core/src/models.ts`, and the per-provider defaults in `llm/providers.ts`.

## 7. Sign-in flows (server-owned state machine)

T3's best UX idea is that every sign-in, whatever the vendor, is one flow object rendered by one
component (`provider-core/src/server/auth.ts`, `ProviderAuthenticationSection.tsx`):

```ts
export interface AuthFlow {
  id: string; connectionId: string;
  phase: "starting" | "waiting" | "verifying" | "succeeded" | "failed" | "cancelled";
  interaction?:
    | { kind: "browser"; url: string; acceptsCallbackPaste?: boolean }
    | { kind: "device_code"; url: string; code: string }
    | { kind: "terminal"; command: string; sessionId: string }    // a PTY on the runner or Computer
    | { kind: "credentials"; fields: { id: string; label: string; secret: boolean; placeholder?: string }[] };
  message?: string; expiresAt: number;
}
```

| Driver | Flow |
|---|---|
| OpenRouter | `browser` (existing PKCE) or `credentials` (paste key) |
| API-key drivers | `credentials` (key, plus base URL for `custom`/`litellm`) → verify by listing models |
| Claude Code on runner | `terminal`: `claude auth login` in a runner PTY (reuse the Computer terminal plumbing, `do/terminal.ts`); Mac app opens it locally |
| Claude Code on Computer | `terminal` (exists as a PTY relay, `computer.ts:807-865`) with `acceptsCallbackPaste` |
| Codex | `terminal`: `codex login` (device auth when remote: `codex login --device-auth`) |
| ACP agents | from the agent's advertised `authMethods`: browser or terminal |
| Ollama | none; `verifying` checks the local port |

A flow expires after 5 minutes, only one runs per connection, and it belongs to the web session that
started it. **Sign out stops the connection's running sessions first**, so a resumed session can't
keep the old account.

## 8. The `LLM` interface gets streaming

```ts
export interface LLM {
  chat(req: ChatRequest): Promise<ChatResult>;
  stream?(req: ChatRequest, signal?: AbortSignal): AsyncIterable<ChatDelta>;   // new, optional
}
export type ChatDelta =
  | { type: "text"; text: string } | { type: "reasoning"; text: string }
  | { type: "tool_call"; index: number; id?: string; name?: string; argsDelta?: string }
  | { type: "usage"; usage: Usage } | { type: "done"; finishReason: string };
```

Implemented for `openai-compatible` (SSE `chat/completions` with `stream: true`,
`stream_options.include_usage`) and `anthropic` (Messages SSE). The harness uses `stream` when
present and falls back to `chat`. This is what lets API-key bots stream tokens like the Claude plan does.

## 9. Work items (P1)

1. `runtime/types.ts`, `runtime/registry.ts`: unified registry, capabilities, descriptors, failure, redact.
2. `openai-compatible` flavors table; add google, groq, deepseek, mistral, together, fireworks, cerebras, ollama, lmstudio.
3. `LLM.stream` for openai-compatible and anthropic.
4. `shipwith` driver and spec quick-edit take a `ModelSelection` and `resolveLLM` (remove the OpenRouter hard-wire).
5. Migration `0012`, backfill script, `connections/*` modules and routes; old routes become adapters.
6. Runner protocol v4 (`runner-protocol.ts`, `apps/cli/src/runner.ts`), probes per driver.
7. Catalog: bundled JSON, R2 copy, merge logic, `/api/catalog`.
8. Roles: table, `resolveRole` iterator, failover policy, handoff builder.
9. Auth flow server side for credentials, OpenRouter, terminal-on-runner.
10. Tests from 06 §2-3 (contract suite over every driver, replay fixtures for Claude and Codex, failover and handoff unit tests).

P7 (after P1): `acp` generic driver + `gemini` and `grok` flavors, `opencode`, `cursor`, each with a
recorded replay fixture before it's merged.
