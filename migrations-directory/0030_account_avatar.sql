-- 头像 is the account's (Ke Li 2026-12-28: 「它是应该跟着上级的账号走的，不应该说每个群里面存一份」).
-- First step: the account keeps it, and a group shows the account's where there is one. Each group
-- still keeps its own copy as before, so a release from before this one goes on working.
--
-- avatar: NULL the Google picture, 'none' no avatar, else the id of the photo in account_avatars
-- (as members.avatar in a group). avatar_at: when the account's own was settled; NULL until then,
-- and a group shows what it has itself.
ALTER TABLE accounts ADD COLUMN avatar TEXT;
ALTER TABLE accounts ADD COLUMN avatar_at TEXT;
-- The picture of the Google account, from the last sign-in.
ALTER TABLE accounts ADD COLUMN google_picture TEXT;

-- The photo itself: one for an account, under a random id that changes with every upload.
CREATE TABLE account_avatars (
  id           TEXT PRIMARY KEY,
  account_id   TEXT NOT NULL UNIQUE REFERENCES accounts (id) ON DELETE CASCADE,
  image        BLOB NOT NULL,
  created_at   TEXT NOT NULL
);
