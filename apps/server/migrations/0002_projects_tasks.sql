-- Projects group agents (one project per agent) and own a Delegate board of tasks.

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '📁',
  color TEXT NOT NULL DEFAULT '#6b7280',
  description TEXT NOT NULL DEFAULT '',
  default_model TEXT,
  auto_assign INTEGER NOT NULL DEFAULT 0,
  supabase_ref TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  archived_at INTEGER,
  UNIQUE(account_id, slug)
);
CREATE INDEX IF NOT EXISTS projects_account ON projects(account_id);

ALTER TABLE bots ADD COLUMN project_id TEXT REFERENCES projects(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS bots_project ON bots(project_id);

-- A unit of delegated work. Lifecycle: unassigned → queued (on an agent) → running → done | failed | cancelled.
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  services TEXT NOT NULL DEFAULT '[]',
  estimate_min INTEGER NOT NULL DEFAULT 15,
  estimating INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unassigned',
  bot_id TEXT REFERENCES bots(id) ON DELETE SET NULL,
  position REAL NOT NULL DEFAULT 0,
  run_id TEXT,
  cost REAL,
  summary TEXT,
  created_by TEXT NOT NULL DEFAULT 'user',
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER
);
CREATE INDEX IF NOT EXISTS tasks_project ON tasks(project_id, status, position);
CREATE INDEX IF NOT EXISTS tasks_bot ON tasks(bot_id, status, position);
