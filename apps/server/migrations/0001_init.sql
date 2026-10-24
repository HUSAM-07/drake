-- shipwith D1 schema: global, relational data. Per-bot state lives in BotAgent Durable Objects.

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  settings TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tokens (
  hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,            -- web | cli | api
  label TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  last_used_at INTEGER
);
CREATE INDEX IF NOT EXISTS tokens_account ON tokens(account_id);

-- Device-style CLI login: CLI starts, user approves in the web app, CLI polls.
CREATE TABLE IF NOT EXISTS cli_logins (
  code TEXT PRIMARY KEY,
  poll_secret TEXT NOT NULL,
  account_id TEXT,
  token TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bots (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  handle TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  model TEXT,
  emoji TEXT NOT NULL,
  color TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  section TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  heartbeat_minutes INTEGER,
  webhook_secret TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(account_id, handle)
);
CREATE INDEX IF NOT EXISTS bots_account ON bots(account_id);

CREATE TABLE IF NOT EXISTS groups_ (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  bot_ids TEXT NOT NULL,         -- JSON array (2-6 bots)
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  body TEXT NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(account_id, name)
);

CREATE TABLE IF NOT EXISTS shared_memory (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  bot_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shared_memory_account ON shared_memory(account_id);

-- Connector credentials (AES-GCM encrypted) and public metadata.
CREATE TABLE IF NOT EXISTS connectors (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,            -- telegram | slack
  config_enc TEXT NOT NULL,
  public TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, kind)
);

-- External conversations linked to an account (Telegram chats, Slack channels/DMs).
CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  external_id TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  active_bot_id TEXT,
  proactive INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  UNIQUE(account_id, kind, external_id)
);

CREATE TABLE IF NOT EXISTS link_codes (
  code TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Inbound dedupe for connector webhooks (Telegram update_id, Slack event_id).
CREATE TABLE IF NOT EXISTS inbound_seen (
  key TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);
