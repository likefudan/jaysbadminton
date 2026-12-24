-- 建群 in one step, a number for every group, and a group's name changed only after review
-- (Ke Li 2026-12-24).

-- Every group's number, counted from 0 and its own for good: it stays with a group that is stopped, and
-- with the id of one that is gone, so no other group ever gets it (AUTOINCREMENT never gives a number
-- twice). 0 to 3 are the four groups that had websites of their own, by the id each has or will have
-- here (newGroup.ts adoptGroup); every other group is counted from 4, in the order they were made.
CREATE TABLE group_numbers (
  number    INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id  TEXT NOT NULL UNIQUE,
  given_at  TEXT NOT NULL
);
INSERT INTO group_numbers (number, group_id, given_at) VALUES
  (0, 'moved-jays', '2026-12-24T00:00:00.000Z'),
  (1, 'moved-sbbc', '2026-12-24T00:00:00.000Z'),
  (2, 'moved-coco', '2026-12-24T00:00:00.000Z'),
  (3, 'moved-bewithyou', '2026-12-24T00:00:00.000Z');
INSERT INTO group_numbers (group_id, given_at)
  SELECT id, created_at FROM groups WHERE id NOT IN (SELECT group_id FROM group_numbers) ORDER BY created_at, id;
ALTER TABLE groups ADD COLUMN number INTEGER;
UPDATE groups SET number = (SELECT n.number FROM group_numbers n WHERE n.group_id = groups.id);
CREATE UNIQUE INDEX groups_number ON groups (number);

-- An application now says all that making the group takes, and the group is made the moment it is
-- approved. It asks for no password: such a group has no 安全 PIN until its Owner sets one, with a code
-- sent to their email (passwordReset.ts). An application from before has none of these columns
-- filled: its applicant makes the group after the approval, as then.
ALTER TABLE applications ADD COLUMN slug TEXT;
ALTER TABLE applications ADD COLUMN theme TEXT;
ALTER TABLE applications ADD COLUMN approval INTEGER;
ALTER TABLE applications ADD COLUMN username TEXT;
-- Since when someone's approval is making the group: one at a time, or two would write the same database.
ALTER TABLE applications ADD COLUMN making_at TEXT;
-- The 群号 asked for is held while the application waits.
CREATE UNIQUE INDEX applications_slug ON applications (slug) WHERE status = 'pending' AND slug IS NOT NULL;

-- A new name for a group waits here for the 超级管理员, a 网站管理员 or a 审核员; until then the group
-- keeps the name it has. One waiting per group: asking again replaces it.
CREATE TABLE renames (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id      TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  old_name      TEXT NOT NULL,
  new_name      TEXT NOT NULL,
  asked_by      TEXT NOT NULL,          -- the name in the group of who asked
  asked_email   TEXT,                   -- and their account's address, where they have one
  asked_at      TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_at    TEXT,
  decided_by    TEXT,
  decision_note TEXT
);
CREATE UNIQUE INDEX renames_one_open ON renames (group_id) WHERE status = 'pending';
CREATE INDEX renames_status ON renames (status, asked_at);
