-- Coding agents: spec → PR → deploy. A project can point at a repo, pick an agent (driver + where
-- it runs) and a deploy target; its spec_to_pr tasks move through the pipeline's stages.

ALTER TABLE accounts ADD COLUMN plan TEXT NOT NULL DEFAULT 'free';

-- JSON: { provider, fullName, installationId, defaultBranch, cloneUrl, htmlUrl, private }
ALTER TABLE projects ADD COLUMN repo TEXT;
-- JSON: { driver: "claude-code" | "codex", host: "cloud" | "local", runnerId?, model? }
ALTER TABLE projects ADD COLUMN agent TEXT;
-- JSON: { kind: "shipwith-cloudflare" | "cloudflare" | "vercel" | "none", backend?: "supabase" }
ALTER TABLE projects ADD COLUMN deploy TEXT;
-- Managed deploys: the app's DNS label under the apps domain.
ALTER TABLE projects ADD COLUMN app_slug TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS projects_app_slug ON projects(app_slug) WHERE app_slug IS NOT NULL;

ALTER TABLE tasks ADD COLUMN kind TEXT NOT NULL DEFAULT 'task';
ALTER TABLE tasks ADD COLUMN stage TEXT;
ALTER TABLE tasks ADD COLUMN spec TEXT;
ALTER TABLE tasks ADD COLUMN branch TEXT;
ALTER TABLE tasks ADD COLUMN pr_number INTEGER;
ALTER TABLE tasks ADD COLUMN pr_url TEXT;
ALTER TABLE tasks ADD COLUMN head_sha TEXT;
ALTER TABLE tasks ADD COLUMN preview_url TEXT;
ALTER TABLE tasks ADD COLUMN deploy_url TEXT;
ALTER TABLE tasks ADD COLUMN agent_session TEXT;
ALTER TABLE tasks ADD COLUMN stage_error TEXT;
-- JSON: [{ name, text }] documents the spec is written from.
ALTER TABLE tasks ADD COLUMN docs TEXT NOT NULL DEFAULT '[]';
CREATE INDEX IF NOT EXISTS tasks_pr ON tasks(pr_number) WHERE pr_number IS NOT NULL;

-- GitHub App installations an account connected (webhooks arrive per installation).
CREATE TABLE IF NOT EXISTS scm_installations (
  installation_id TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'github',
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  account_login TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, installation_id)
);
CREATE INDEX IF NOT EXISTS scm_installations_account ON scm_installations(account_id);
