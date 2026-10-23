-- Sign in with Google / Apple.

-- One row per provider account linked to a shipwith account. Lookups go by (provider, subject),
-- so a later email change at the provider still finds the account. `email` is the latest one
-- the provider reported (for Apple it may be a Hide My Email relay address).
CREATE TABLE IF NOT EXISTS identities (
  provider TEXT NOT NULL,        -- google | apple
  subject TEXT NOT NULL,         -- the provider's stable user id (id_token `sub`)
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  email TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX IF NOT EXISTS identities_account ON identities(account_id);

-- One-time codes that hand a finished provider sign-in to the web app. The callback redirects
-- with the code in the URL fragment; the SPA trades it for a session token once, within minutes.
CREATE TABLE IF NOT EXISTS login_codes (
  hash TEXT PRIMARY KEY,         -- sha256 of the code
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created INTEGER NOT NULL DEFAULT 0, -- 1 when this sign-in created the account
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
