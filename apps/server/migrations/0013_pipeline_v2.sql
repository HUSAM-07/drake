-- Spec-to-PR v2 (docs/plans/next-phase/02-pipeline.md). A project opts in with pipeline = 'v2';
-- its new spec tasks are run by a SpecTask Durable Object (event log, receipts, outbox) and the
-- tasks row becomes a mirror of that projection for lists and the board. v1 tasks keep running in
-- AccountHub's CodingPipeline.
ALTER TABLE projects ADD COLUMN pipeline TEXT;          -- NULL | 'v1' | 'v2'
ALTER TABLE projects ADD COLUMN coding_config TEXT;     -- JSON: { setup, checks, monitorWindowMin }
ALTER TABLE tasks ADD COLUMN pipeline TEXT;             -- 'v2' for SpecTask-run tasks
CREATE INDEX IF NOT EXISTS tasks_pr ON tasks(account_id, pr_number) WHERE kind = 'spec_to_pr';
