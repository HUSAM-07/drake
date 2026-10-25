-- Notification center: what agents did while you weren't looking (approvals, scheduled runs,
-- finished or failed work). One row per notice; read_at is set when you open it, open the bot's
-- chat, decide the approval, or mark all read.

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  bot_id TEXT,                   -- the agent it's about, if any
  kind TEXT NOT NULL,            -- approval | message | routine.done | routine.failed | run.failed | task.done | task.failed | coding.review | coding.deployed | coding.failed
  category TEXT NOT NULL,        -- needs_you | scheduled | updates (the panel's tabs)
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link TEXT,                     -- in-app path to open, e.g. /app/bot/bot_x
  data TEXT NOT NULL DEFAULT '{}', -- JSON: { approvalId?, runId?, taskId?, projectId?, ... }
  created_at INTEGER NOT NULL,
  read_at INTEGER
);
CREATE INDEX IF NOT EXISTS notifications_account ON notifications(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_unread ON notifications(account_id, read_at);
