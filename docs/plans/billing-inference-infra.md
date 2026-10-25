# Plan: billing, inference providers, subscriptions, and your-own-Cloudflare

Status: proposal (2026-10-25). Nothing here is built yet. Research sources are linked inline.

shipwith has two use cases: **always-on agents** (bots with routines, inboxes, connectors) and
**coding agents** (a spec goes in, a PR comes out; workflow first). This plan covers:

1. Paid plans through Dodo Payments, with the platform paying for inference.
2. Bring-your-own inference keys for every major provider.
3. Whether users can plug in Claude Max, ChatGPT Plus/Pro (Codex) and other subscriptions.
4. A horizontally scalable design on Cloudflare that is not tied to one interface.
5. Letting users run the data plane (Workers, Durable Objects, Workflows, Containers) in their own
   Cloudflare account.

---

## 0. Decisions in one screen

| Question | Answer |
|---|---|
| Payments | Dodo Payments as merchant of record (it handles tax). Use checkout sessions, the customer portal, change-plan and Standard Webhooks. Malaysia payouts are supported. |
| Who enforces usage caps | **We do.** Dodo doesn't block usage at zero balance. Each account's Durable Object (`AccountHub`) holds the authoritative budget. Dodo only bills. |
| Platform-paid inference | Your Anthropic and OpenRouter keys go through a **platform** Cloudflare AI Gateway. Cost is metered per account against the plan's budget. |
| BYO keys | Supported for any provider. Keys are encrypted per account and pass through a separate **`byok_only`** AI Gateway, so a failing user key can never fall back to billing us. |
| Claude Pro/Max in our harness | **No.** Anthropic forbids third-party apps from routing requests through Pro/Max credentials. Allowed: run the **unmodified Claude Code binary** inside the user's own Computer, with the user signing in through Anthropic's own flow. |
| ChatGPT Plus/Pro (Codex) | **Not via the Codex app-server** (OpenAI says it was never permitted for hosted services). **Yes via "Sign in with ChatGPT"** once OpenAI approves us from the waitlist. |
| Copilot / Gemini / others | Copilot SDK with the user's GitHub token: likely allowed, terms unclear. Gemini CLI OAuth: not allowed, so use AI Studio or Vertex keys. Others: API keys. |
| Scaling | Stateless Worker in front, one Durable Object per account and per bot (already the case), D1 only as a directory, Queues for async work. Every interface (web, CLI, Slack, Telegram, email, API) is a client of one Agent API. |
| Own Cloudflare account | One codebase with two data-plane targets: *hosted* (ours) or *your Cloudflare*. Connect with Cloudflare OAuth and deploy our CI-built bundle through the Script Upload API. The control plane (auth, billing, directory) stays ours. |

---

## 1. Plans and entitlements

### 1.1 Plans

| | **Starter $8/mo** | **Pro $20/mo** | **Max $89/mo** |
|---|---|---|---|
| Always-on agents (bots, routines, inbox, connectors) | ✓ | ✓ | ✓ |
| Coding agents (spec → PR, Computer for builds and tests) | — | ✓ | ✓ |
| Included platform inference (at our cost) | ~$3 | ~$8 | ~$45 |
| Computer (container) hours | light (shell, files) | ✓ | ~5× Pro |
| Bots | e.g. 3 | e.g. 10 | e.g. 30 |
| BYO keys | ✓ (doesn't use the budget) | ✓ | ✓ |

These numbers are **starting points to tune**. What they're based on:
- **Net revenue after Dodo's fees.** The fees are 4% + $0.40 per transaction, plus 0.5% for subscriptions and 1.5% more for international cards ([pricing page](https://dodopayments.com/pricing); confirm with Dodo). That nets about $7.10–7.24 on $8, $18.40–18.70 on $20, and $83.26–84.60 on $89.
- **Measured run costs.** A real production chat run cost **$0.0177** (from the Trace Waterfall smoke test). So $3 covers about 170 such runs, and coding runs are 10–50× that.
- **Margin.** About 40–50% gross margin after inference plus Cloudflare costs (DO requests, Workflows steps, container time). Measure those per account from the start (see 2.4) and revisit after a month of data.

**What a plan is in code:** one row per plan in `plans` (D1), mirrored by a typed constant in `packages/core`:

```ts
interface Entitlements {
  plan: "free" | "starter" | "pro" | "max";
  codingAgents: boolean;
  maxBots: number;
  inferenceBudgetUsd: number;      // per billing period, platform-paid calls only
  computerMinutes: number;         // per billing period
  status: "active" | "grace" | "restricted"; // from the Dodo subscription status
}
```

### 1.2 Where entitlements are checked

| Gate | Where | What happens when it's refused |
|---|---|---|
| Create a bot over `maxBots` | `POST /api/bots` | 402 with an upgrade link |
| Start a coding run (task board, spec → PR) without `codingAgents` | `AccountHub.claimTask` and the run kick | The run doesn't start. The task shows "Needs Pro". |
| Start the Computer over `computerMinutes` | `Computer` DO `ensureRunning` | Tool result "Computer time used up"; the agent tells the user |
| A platform-paid model call over budget | `Budget.reserve()` before every `llm.chat` (section 2.3) | The run pauses with `waiting: budget`. Always-on routines are skipped and a notice is posted. BYOK calls are unaffected. |

---

## 2. Inference: one provider layer, three ways to pay

### 2.1 Today

- `packages/core/src/llm/openrouter.ts` implements the `LLM` interface (OpenAI-style chat completions with usage and cost).
- `apps/server/src/connectors/openrouter.ts` resolves the account's BYO OpenRouter key (OAuth PKCE or pasted, stored encrypted in `connectors`), with `OPENROUTER_API_KEY` as an allow-listed fallback.
- Cost comes from OpenRouter's `usage.cost`, and the trace and runs depend on it.

### 2.2 Target: a resolver plus a few wire adapters

```
harness ──► LLM interface ──► ProviderResolver(account, model) ──► adapter ──► AI Gateway ──► provider
                                    │                                  ▲
                                    ├─ who pays: platform | byok        │ openai-compatible | anthropic | gemini | bedrock
                                    └─ base URL + headers + price table ┘
```

- **`ProviderResolver`** (server): given `(accountId, model)`, returns `{ adapter, baseUrl, headers, payer, priceTable }`.
  - Order: the account's own key for that provider, then the account's OpenRouter key (which can serve any model), then the platform key if the plan allows it, then a clear "connect a key or upgrade" error.
  - The result is cached per run, as `llmKey` is today.
- **Adapters** (core, pure, unit-tested against recorded fixtures):
  - `openai-compatible`: OpenRouter, OpenAI, Azure OpenAI, Groq, xAI, DeepSeek, Mistral, Together, Fireworks, Cerebras, Perplexity, Workers AI. This is today's class, generalised.
  - `anthropic`: the native Messages API, so prompt caching (`cache_control`), extended thinking and the cache-token fields work properly.
  - `gemini`: AI Studio and Vertex.
  - `bedrock`: SigV4 signing, done by AI Gateway or in the adapter.
- **Model ids** stay `vendor/model` (as now). `models.ts` gains a provider→adapter map and a **price table**, because only OpenRouter returns cost. Every span and run still gets `cost`. For BYOK calls it's shown as "on your key" and not counted against the budget.
- **AI Gateway, two gateways** ([docs](https://developers.cloudflare.com/ai-gateway/features/unified-billing/)):
  - `shipwith-platform`: our stored keys. Per-request metadata `{account, run, bot}` gives us logs and analytics per tenant.
  - `shipwith-byok`: `byok_only = true`. The user's key is sent on the request and passed through unchanged. If it fails we get an HTTP 400, never a silent fallback to our billing.
  - Gateway caching, retries and rate limits come for free. The gateway is optional per adapter, so local dev and the fake fixture keep working.

### 2.3 Metering and hard caps (horizontally safe)

- **The ledger lives in `AccountHub`** (one Durable Object per account). Its single writer gives a strongly consistent budget without D1 hot spots.
- **Reserve and settle:** before a platform-paid call, `reserve(runId, step, estimateUsd)`. The estimate is input tokens (we already estimate them for compaction) × price plus max output × price. After the call, `settle(actual)`. A reservation expires after 10 minutes if the call never settles.
- The harness gets a small `Budget` interface next to `limits`, so core stays pure and the server injects the DO-backed implementation. The head start and the Workflows steps both go through it, and the existing step memo keeps a retried step from charging twice.
- **Rollups:** `AccountHub` writes `usage_periods(account_id, period, inference_usd, computer_min, runs)` to D1 at most once a minute (via Queue) for the dashboards and admin.
- **Dodo meters (optional, later):** only if we sell overage or top-up credits. Send `POST /events/ingest` with `event_id = runId:step` (the idempotency key). Ingest isn't on the hot path and can't backfill more than 1 hour, so a Queue consumer batches it.
- **User-facing:** Settings → Usage shows the budget bar (e.g. "$5.20 of $8 this period"), a per-bot breakdown, and the Trace and Context Map we already have.

### 2.4 Cost observability from day one

Each run already records cost and spans. Add `computer_ms` per run (from the Computer DO), plus counts of DO requests and Workflows steps. That makes margin per plan a SQL query, not a guess.

---

## 3. Subscriptions (Claude Max, ChatGPT Plus/Pro, Copilot, …)

| Access path | Allowed? | What we build |
|---|---|---|
| Our Anthropic or OpenRouter key for paid plans | Yes | Platform gateway (section 2). Our harness calls the Messages API. |
| User's Anthropic, OpenAI, Google, Azure, Bedrock or Vertex API key | Yes | `byok_only` gateway |
| User's OpenRouter account | Yes | Already built (OAuth PKCE) |
| User's **Claude Pro/Max** token inside our harness | **No** ([legal & compliance](https://code.claude.com/docs/en/legal-and-compliance): no routing through Pro/Max credentials, no collecting or intermediating claude.ai tokens; enforced server-side since Jan 2026) | Don't build it |
| **Unmodified Claude Code binary** in the user's Computer, user signs in with Anthropic's own flow | Yes (Commercial Terms: don't remove auth methods, don't pay for, resell or intermediate their usage, don't use "Claude Code" in our product name) | **"Claude Code engine" for coding agents.** Our task board hands the spec to `claude -p` in the user's container. The user signs in once through the browser take-over. We stream its output into our trace. Usage comes from *their* plan; we never see the token. |
| Claude Code or Agent SDK running on **our** key for paid plans | Unclear | Ask Anthropic sales in writing before using it. Until then, coding agents on platform inference use our own harness. |
| ChatGPT Plus/Pro via the **Codex app-server**, hosted | **No** ([docs](https://learn.chatgpt.com/docs/app-server): "never been permitted for commercial or hosted services") | — |
| ChatGPT Plus/Pro via **Sign in with ChatGPT** | Yes, once approved (paid or hosted apps join the waitlist) | Apply now. When approved, add it as a provider whose usage counts against their plan. |
| Codex CLI binary in the user's Computer with their own login | Unclear (not covered by the docs we found) | Ask OpenAI alongside the waitlist application |
| GitHub Copilot via the Copilot SDK (GA Jun 2026) with the user's GitHub OAuth token | Likely; terms for multi-user hosting not spelled out | A later provider. We already have GitHub OAuth for PRs. |
| Gemini CLI / Code Assist OAuth in our harness | **No** (Google may suspend accounts) | AI Studio or Vertex keys |
| SuperGrok, Mistral plans | Unclear, looks partner-only | API keys |

**In short:** subscriptions plug in only where the vendor's own binary or official sign-in does the
authentication. For coding agents that's a real product: "bring your Claude Max, run it on our
infra". It belongs in the **Computer** as an engine choice, not in the harness's model picker.

---

## 4. Horizontally scalable, interface-decoupled architecture (on Cloudflare)

```
 Interfaces (all clients of one Agent API)
 web app · CLI (npm shipwith) · Slack · Telegram · email · webhooks · public REST/WS API
                          │  (JWT issued by the control plane)
 ┌────────────────────────▼───────────────────────────────────────────────┐
 │ CONTROL PLANE (always ours)                                            │
 │ Worker: auth/OIDC, billing (Dodo), entitlements, directory (D1),       │
 │ provider keys vault, tenant deployer (BYO Cloudflare), admin           │
 └────────────────────────┬───────────────────────────────────────────────┘
                          │  routes by account → data-plane URL (ours or theirs)
 ┌────────────────────────▼───────────────────────────────────────────────┐
 │ DATA PLANE (hosted: our account · or: the user's Cloudflare account)   │
 │ Worker (stateless) → AccountHub DO (1/account: ledger, team, tasks)    │
 │                    → BotAgent DO (1/bot: transcript, runs, spans)      │
 │                    → Workflows (durable runs) · Containers (Computer)  │
 │                    → R2 (files, uploads) · Queues (webhooks, usage)    │
 │                    → AI Gateway (platform | byok_only) → providers     │
 └────────────────────────────────────────────────────────────────────────┘
```

**Patterns, and how we already follow them:**

- **Partition by owner.** Every hot write goes to a per-account or per-bot Durable Object (`AccountHub`, `BotAgent`, `Computer`), so capacity grows with the number of objects, with no shared lock. bdots does the same (`UserHub` → `BotAgent`, named `userId:botId`, with ownership checked before routing). Adopt its **`ownsInstance` check** explicitly in our router.
- **D1 is a directory, not a hot path.** It holds accounts, identities, bots index, plans, subscriptions, webhook events and usage rollups. Per-call counters never touch D1. If D1 write volume grows, move more per-account state into `AccountHub`'s SQLite. There's no need to shard D1 early.
- **One contract for every interface.** The harness (`packages/core`) is already pure. `protocol.ts` already defines the realtime events. Make the **Agent API** the only entry point:
  - publish an OpenAPI spec of `/api/*` plus the WS event types;
  - the web app, the CLI, chat connectors and third-party integrations are all clients of it;
  - no interface reaches into storage.
  This is what lets the data plane move to the user's account without the UI noticing.
- **Async work on Queues.** Dodo webhooks are verified, deduplicated on `webhook-id`, and answered 200 immediately. Inbound chat messages, usage export and email go the same way, with idempotency keys everywhere (`webhook-id`, `runId:step`).
- **Durable execution.** Workflows runs with the head start (already in place). The engine abstraction (`engine/workflows.ts`, `engine/temporal.ts`) stays. It's the escape hatch if a tenant needs something other than Workflows.
- **Stateless edges.** Auth is a signed JWT verified in the Worker with no session store. Rate limits use the Workers rate-limiting binding per account.
- **Failure isolation.** A runaway account can only exhaust its own DO, its own budget and its own container. AI Gateway rate limits apply per gateway.

---

## 5. Run on your own Cloudflare account

**Why:** heavy users and companies want the agents, data and Computer in their own account (data
residency, their own limits, their own Cloudflare bill). We still provide the product, updates,
the UI and the control plane.

**How it works** (based on the research into bdots and the Cloudflare APIs):

1. **Connect.** Settings → Infrastructure → "Use my Cloudflare".
   - The main path is **Cloudflare OAuth** (Authorization Code). It asks for Workers Scripts, D1, R2, Containers and Queues edit, plus account read. The user picks the account on Cloudflare's consent screen. The token is stored encrypted in the control plane.
   - Fallback: an **account-owned API token** created from a pre-filled template URL, for accounts where an admin blocks OAuth apps.
2. **Provision** (a `TenantDeployer` running as a Workflow in the control plane, so it is resumable and idempotent):
   - create D1 `shipwith`, R2 `shipwith-files` and the queues, and save their ids in `cf_tenants`;
   - upload **our CI-built bundle** via the Script Upload API (`PUT /accounts/{id}/workers/scripts/shipwith`, multipart `metadata` with bindings and DO migrations);
   - register Workflows (`PUT /accounts/{id}/workflows/{name}`);
   - point Containers at our **public image** (Docker Hub, `default` scheduling policy), so the user never builds or pushes anything;
   - set secrets: the tenant's signing key, and their provider keys if they choose;
   - apply D1 migrations.
3. **Trust.** The data plane accepts only JWTs signed by our control plane for that tenant (per-tenant key, rotated). It never sees user passwords. Billing and identity never leave the control plane.
4. **Route.** The control plane's directory maps `account → data-plane origin` (`shipwith.<their-subdomain>.workers.dev` or their custom domain). The web app and CLI ask the control plane once, then talk to that origin directly.
5. **Update.** Each release runs the same deployer for every tenant, in waves (canary tenants first), and records `deployed_version` and the migration tag. A failed tenant stays on its previous version and shows "update pending" in its Settings.
6. **Leave.** Disconnect keeps their data where it is. We stop deploying and revoke the token.

**Billing for BYO Cloudflare (decision needed):** the user pays Cloudflare for compute and can use BYO keys for inference. Options:
- (a) the same plans with inference included;
- (b) a cheaper "platform" price when both infra and keys are theirs.

**Not chosen:**
- Deploy-to-Cloudflare button. It only clones public repos, Workflows and Containers aren't listed as supported resources, and it cuts the user off from our update path. Offer it later only as "fork and own".
- Workers for Platforms. It isolates tenants in *our* account, which is useful later for hosted isolation but isn't self-hosting.

**Verify before committing to this path (spike):**
- one raw-API upload of a Worker with DOs, Workflows and a Container into a test account;
- the OAuth scope ids for D1, Containers and Workflows;
- refresh-token lifetime.

The research couldn't confirm these.

---

## 6. Data model additions (D1, control plane)

```sql
billing_customers (account_id PK, dodo_customer_id UNIQUE, created_at)
subscriptions     (dodo_subscription_id PK, account_id, plan_key, status, period_start, period_end,
                   cancel_at_period_end, scheduled_plan_key, last_event_at)
webhook_events    (webhook_id PK, type, received_at, processed_at)
plans             (plan_key PK, dodo_product_id, price_usd, entitlements_json)
usage_periods     (account_id, period, inference_usd, byok_calls, computer_min, runs, PRIMARY KEY (account_id, period))
provider_keys     (account_id, provider, ciphertext, last4, source, label, created_at, PRIMARY KEY (account_id, provider))
                  -- generalises today's "openrouter" connector row; migrate it in place
cf_tenants        (account_id PK, cf_account_id, auth_kind, token_ciphertext, worker_origin,
                   d1_id, r2_bucket, deployed_version, migration_tag, status, updated_at)
```

Webhook handling: verify the Standard Webhooks signature on the raw body (`client.webhooks.unwrap`),
then `INSERT … ON CONFLICT DO NOTHING` on `webhook_id`. Apply subscription events only when
`timestamp > last_event_at`, because Dodo can deliver them out of order.

| Dodo status | Entitlement status |
|---|---|
| `active` | `active` |
| `on_hold`, `past_due` | `grace` (3 days), then `restricted` |
| `cancelled`, `expired`, `failed` | back to free at the end of the period |

---

## 7. Phases (each ships on its own)

- [ ] **Phase 0: spikes and questions (≈2 days)**
  - [ ] Dodo test mode: check that checkout `metadata.account_id` reaches `subscription.*` webhooks; try change-plan proration and the portal.
  - [ ] AI Gateway: check that `byok_only` returns 400 on a bad key, and that per-request metadata shows in logs.
  - [ ] Cloudflare: raw-API deploy of DOs, Workflows and a Container into a test account; get the OAuth scope ids.
  - [ ] Email Anthropic sales (Claude Code or Agent SDK on our key; the hosted-binary case). Apply for Sign in with ChatGPT.
- [ ] **Phase 1: provider layer and BYOK for all providers**
  - Build `ProviderResolver` and the openai-compatible, anthropic and gemini adapters, plus the price table.
  - Migrate the connector to `provider_keys`; add the two gateways.
  - Settings → Model providers (connect a key per provider, test it, show last4).
  - Core tests on recorded fixtures; e2e uses the fake provider for each adapter.
- [ ] **Phase 2: metering, entitlements and caps**
  - Build the `Budget` interface in the harness, the `AccountHub` ledger (reserve and settle), and the `usage_periods` rollup.
  - Add the gates from section 1.2 and the "budget paused" run state. Settings → Usage.
  - Ships with a "free" plan only, so it is safe to deploy before billing exists.
- [ ] **Phase 3: Dodo billing**
  - Create the products, with long period and monthly frequency.
  - `POST /api/billing/checkout`, `/portal` and `/change-plan`; `POST /webhooks/dodo` going to a Queue.
  - Pricing page, upgrade prompts at each gate, invoices through the portal.
  - e2e against Dodo test mode, using test cards for success, decline and renewal failure.
- [ ] **Phase 4: platform-paid inference**
  - You supply the Anthropic and OpenRouter keys as Worker secrets (you set them; they are never pasted into chat).
  - Platform gateway on, paid plans resolve to it. Alert on daily spend and at 80% of budget per account.
- [ ] **Phase 5: coding agents on Pro and Max**
  - Gate spec → PR and Computer minutes.
  - Add "Claude Code engine" (the unmodified binary in the Computer, the user's own Anthropic sign-in) as an opt-in, pending Phase 0's answer.
- [ ] **Phase 6: your own Cloudflare**
  - Connect, then `TenantDeployer`, the directory routing, per-tenant JWT trust, and wave updates.
  - Settings → Infrastructure.

---

## 8. Decisions needed from you

1. The included inference budget and bot limits per plan (section 1.1 has the starting points).
2. When a budget runs out: hard stop until renewal, or paid top-ups (Dodo credits with overage)?
3. Whether there's a free tier or trial (e.g. BYO key only, 1 bot), and its length.
4. Pricing when a user brings their own Cloudflare account, or both Cloudflare and keys (section 5).
5. Whether to apply for Sign in with ChatGPT now and email Anthropic sales (Phase 0).
