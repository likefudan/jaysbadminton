-- One account, several ways in (Ke Li 2026-12-25: Apple 和 Google 登录共用一个账号). The way an account
-- was made with stays in accounts (provider, sub), and everything goes on by it as before; a way linked
-- later is a row here, and signing in with it is signing in as that account (src/worker/logins.ts).
-- What signs in is one or the other, never both: the account an added way had, if it held nothing, is
-- gone when it is linked. One of each kind for an account, so Apple on the web can be the same row later.
CREATE TABLE account_logins (
  provider     TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
  sub          TEXT NOT NULL,
  account_id   TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  email        TEXT NOT NULL DEFAULT '',   -- as it was when linked, to show which one it is
  added_at     TEXT NOT NULL,
  PRIMARY KEY (provider, sub),
  UNIQUE (account_id, provider)
);

-- An account that stands alone because its way in was taken off another account on purpose (解绑): it is
-- not linked to a Google account by its address again, as an Apple ID seen for the first time is.
ALTER TABLE accounts ADD COLUMN alone_at TEXT;
