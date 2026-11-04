-- A login code from a Mac app sign-in redeems only with the app's PKCE verifier: this is its
-- S256 challenge. NULL for browser sign-ins, which redeem with the code alone.
ALTER TABLE login_codes ADD COLUMN challenge TEXT;
