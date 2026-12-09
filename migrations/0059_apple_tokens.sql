-- Sign in with Apple: the refresh token Apple gives each site for an Apple ID, kept (encrypted with
-- TOKEN_KEY) only so that deleting the account can revoke the app's access (App Store 5.1.1(v)).
CREATE TABLE apple_tokens (
  apple_sub TEXT PRIMARY KEY,
  refresh_enc TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
