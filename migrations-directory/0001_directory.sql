-- The directory of all groups on the shared website (src/worker/directory.ts): who signs in, which
-- groups there are, who is in which, and applications to start one. What happens inside a group
-- (events, money, contact details) stays in the group's own database.

CREATE TABLE accounts (
  id           TEXT PRIMARY KEY,
  provider     TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
  sub          TEXT NOT NULL,          -- the account's own number at Google or Apple: an email can change hands
  email        TEXT NOT NULL,
  name         TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  UNIQUE (provider, sub)
);

CREATE TABLE groups (
  id           TEXT PRIMARY KEY,       -- names the group's database; never shown, never changes
  slug         TEXT NOT NULL UNIQUE,   -- /g/<slug>; fixed once made, as every event link holds it
  name         TEXT NOT NULL,
  theme        TEXT NOT NULL,
  owner_id     TEXT REFERENCES accounts (id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL
);

-- A copy of what each group's database says, so 「我的群」 needn't ask every group.
CREATE TABLE memberships (
  account_id   TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  group_id     TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  role         TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'organizer', 'member')),
  pending      INTEGER NOT NULL DEFAULT 0,
  joined_at    TEXT NOT NULL,
  PRIMARY KEY (account_id, group_id)
);
CREATE INDEX memberships_group ON memberships (group_id);

CREATE TABLE applications (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id   TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  group_name   TEXT NOT NULL,
  place        TEXT NOT NULL,
  size         TEXT NOT NULL CHECK (size IN ('1-10', '10-30', '30-100', '100+')),
  intro        TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  applied_at   TEXT NOT NULL,
  decided_at   TEXT,
  group_id     TEXT REFERENCES groups (id) ON DELETE SET NULL,
  used_at      TEXT                    -- an approval makes one group, once
);
CREATE INDEX applications_status ON applications (status, applied_at);
-- One application waiting, or approved and not used yet, per account.
CREATE UNIQUE INDEX applications_one_open ON applications (account_id)
  WHERE status = 'pending' OR (status = 'approved' AND used_at IS NULL);
