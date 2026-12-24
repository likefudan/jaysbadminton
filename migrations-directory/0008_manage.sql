-- 管理 in Rally (Ke Li 2026-12-24), for the 超级管理员 and the 审核员.

-- What whoever decided an application wrote to its applicant, if anything.
ALTER TABLE applications ADD COLUMN decision_note TEXT;
-- Who stopped a group and why: the reason goes to its Owner too.
ALTER TABLE groups ADD COLUMN suspended_by TEXT;
ALTER TABLE groups ADD COLUMN suspended_reason TEXT;

-- What the two roles write down about a group, for each other only. A flagged one waits for the
-- 超级管理员 until it is handled.
CREATE TABLE group_notes (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id     TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  by_email     TEXT NOT NULL,
  text         TEXT NOT NULL,
  flagged      INTEGER NOT NULL DEFAULT 0,
  at           TEXT NOT NULL,
  handled_at   TEXT
);
CREATE INDEX group_notes_group ON group_notes (group_id);
CREATE INDEX group_notes_waiting ON group_notes (at) WHERE flagged = 1 AND handled_at IS NULL;

-- 操作记录: who did what in 管理.
CREATE TABLE manage_log (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  at           TEXT NOT NULL,
  by_email     TEXT NOT NULL,
  what         TEXT NOT NULL,          -- 'approve', 'reject', 'stop', 'resume', 'flag', …
  subject      TEXT NOT NULL,          -- the group's name or an email, as it was then
  detail       TEXT
);
