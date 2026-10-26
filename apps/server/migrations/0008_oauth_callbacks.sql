-- Google / Apple sign-in callbacks, settled once. A browser can load the callback URL twice (a
-- retried or repeated navigation), but the provider's code works only once: the first request does
-- the work and records where it sent the browser, and a repeat gets the same answer instead of a
-- failure. Keyed by a hash of the provider and code; the recorded location (it can hold a one-time
-- login code) is encrypted. Rows expire after 10 minutes and are pruned by the maintenance cron.
CREATE TABLE IF NOT EXISTS oauth_callbacks (
  key TEXT PRIMARY KEY,
  location TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS oauth_callbacks_expiry ON oauth_callbacks (expires_at);
