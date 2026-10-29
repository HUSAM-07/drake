-- Thread IDs: a short, shareable ID per conversation (thr_ + 10 characters) that people quote
-- when they report a problem. It's a lookup key for support, not a credential: it maps to the
-- account, bot and thread, and every run on it logs the ID (Workers Logs). A cleared chat gets a
-- new ID; the old one keeps resolving, because its runs and traces are kept.
CREATE TABLE threads (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  bot_id TEXT NOT NULL,
  thread TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  cleared_at INTEGER
);
CREATE INDEX threads_bot ON threads (bot_id, thread);
