-- A group that stays stopped for 90 days is deleted, once the 超级管理员 confirms it (Ke Li 2026-12-24).
-- Its Owner is reminded 30 and 7 days before: which reminder went out last, and when.
ALTER TABLE groups ADD COLUMN end_told TEXT;
ALTER TABLE groups ADD COLUMN end_told_at TEXT;

-- What stays of a deleted group: its 群号 and number, which are never given to another group.
CREATE TABLE deleted_groups (
  slug        TEXT PRIMARY KEY,
  number      INTEGER,
  deleted_at  TEXT NOT NULL
);
