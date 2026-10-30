-- Connections (docs/plans/next-phase/01-runtimes.md §3): one row per instance of a driver, an
-- account plus its config. Replaces the "openrouter" and "llm:<provider>" connectors rows and the
-- ProviderId/DriverId split. Work is routed by connection id, never by vendor name.
--
-- Backfill: scripts/backfill-connections.mjs re-encrypts the old keys under each connection's
-- AAD. Until it runs, the server migrates an account's old rows lazily on first read
-- (connections/store.ts), so nothing depends on the order. The old rows stay for one release.
CREATE TABLE connections (
  id          TEXT PRIMARY KEY,            -- con_ + 10 Crockford base32
  account_id  TEXT NOT NULL REFERENCES accounts(id),
  driver      TEXT NOT NULL,               -- 'anthropic' | 'openrouter' | 'openai-compatible' | 'claude-code' | 'codex' …
  flavor      TEXT,                        -- 'groq' | 'google' | NULL
  label       TEXT NOT NULL,               -- "Claude · work"
  color       TEXT,                        -- accent token name, not a hex (design guard)
  host        TEXT NOT NULL DEFAULT 'any', -- 'server' | 'computer' | 'runner:<id>' | 'runner:*' | 'any'
  config_enc  TEXT,                        -- AES-GCM JSON (AAD "connection:<id>"): { apiKey?, baseUrl?, env?, binaryPath? }
  public      TEXT NOT NULL DEFAULT '{}',  -- { last4, host, source, legacyKind }
  status      TEXT,                        -- cached ConnectionStatus JSON
  continuation_key TEXT,                   -- which connections can resume each other's sessions
  disabled    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX connections_account ON connections(account_id);

-- Roles: ordered fallback chains of connection + model. project_id '' is the account default
-- (a NULL in a primary key would let duplicates in).
CREATE TABLE roles (
  account_id  TEXT NOT NULL,
  project_id  TEXT NOT NULL DEFAULT '',
  role        TEXT NOT NULL,               -- 'spec.writer' | 'spec.reviewers' | 'code.builder' | …
  chain       TEXT NOT NULL,               -- JSON: ModelSelection[] in fallback order
  policy      TEXT NOT NULL DEFAULT '{}',  -- { onUsageLimit: 'failover'|'wait', maxWaitMin }
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (account_id, project_id, role)
);

-- A link in a usage-limit cooldown is skipped by every run until it resets.
CREATE TABLE connection_cooldowns (
  connection_id TEXT NOT NULL,
  model         TEXT NOT NULL DEFAULT '',  -- '' = the whole connection
  until         INTEGER NOT NULL,
  reason        TEXT,
  PRIMARY KEY (connection_id, model)
);

-- Sign-in flows (§7): one per connection at a time, owned by the web session that started it.
CREATE TABLE auth_flows (
  id            TEXT PRIMARY KEY,
  account_id    TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  session_key   TEXT NOT NULL,             -- sha256 of the starting session's token
  flow          TEXT NOT NULL,             -- AuthFlow JSON (what the client sees)
  secret_enc    TEXT,                      -- server-only state (a PKCE verifier)
  expires_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX auth_flows_connection ON auth_flows(connection_id);

ALTER TABLE bots ADD COLUMN model_selection TEXT;      -- ModelSelection JSON; supersedes provider + model
ALTER TABLE projects ADD COLUMN autonomy TEXT;         -- 02 §7
