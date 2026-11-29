-- Email updates: when this account's daily digest last went out, so the 15-minute cron sends it
-- once a day (and two overlapping cron runs can't both claim it).
ALTER TABLE accounts ADD COLUMN email_digest_at INTEGER;
