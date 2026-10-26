-- Runner credentials: each machine running `shipwith runner` gets its own secret, scoped to the
-- runner socket and artifact uploads for jobs sent to it (never the whole account), revocable on
-- its own. Only the secret's hash is stored.
CREATE TABLE IF NOT EXISTS runner_credentials (
  id TEXT PRIMARY KEY,           -- the runner id (rnr_…), issued by the server
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT '',
  secret_hash TEXT NOT NULL UNIQUE, -- sha256 of rns_…
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS runner_credentials_account ON runner_credentials(account_id);

-- Socket tickets are signed and live 30 seconds; this makes each one single-use.
CREATE TABLE IF NOT EXISTS socket_tickets_used (
  nonce TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

-- What the approval page shows about the terminal asking to sign in.
ALTER TABLE cli_logins ADD COLUMN host TEXT NOT NULL DEFAULT '';
ALTER TABLE cli_logins ADD COLUMN platform TEXT NOT NULL DEFAULT '';
ALTER TABLE cli_logins ADD COLUMN ip TEXT NOT NULL DEFAULT '';
ALTER TABLE cli_logins ADD COLUMN location TEXT NOT NULL DEFAULT '';
ALTER TABLE cli_logins ADD COLUMN denied INTEGER NOT NULL DEFAULT 0;

-- Tokens record when they were last used (shown in Settings → Developer).
CREATE INDEX IF NOT EXISTS tokens_expiry ON tokens(expires_at) WHERE expires_at IS NOT NULL;
