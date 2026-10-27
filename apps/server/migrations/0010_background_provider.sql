-- Bots on a plan (provider "claude-code": chat runs in the user's own Claude Code) run their
-- background work (heartbeats, routines, webhooks) on an API provider: {"provider","model"} JSON,
-- or NULL for the account's first connected one.
ALTER TABLE bots ADD COLUMN background TEXT;
