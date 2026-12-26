-- 建群's form asks whether a 群号 is free as it is typed. So that nobody learns which groups there are by
-- asking for one 群号 after another: when each account asked of late, and nothing else. Gone after a day.
CREATE TABLE address_checks (
  account_id   TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  at           TEXT NOT NULL
);
CREATE INDEX address_checks_account ON address_checks (account_id, at);
