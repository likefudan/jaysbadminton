-- 退群 (Ke Li 2026-12-26): a member who left of their own accord. They are 已停用 from that moment
-- (status 'inactive'), and left_at says it was their own doing: with nothing owed they are deleted by
-- themselves after the group's 退群 days, with money owed they stay until someone who runs the group
-- sees to it.
ALTER TABLE members ADD COLUMN left_at TEXT;
-- They asked to come back while the group reviews who joins; cleared when they are let back in.
ALTER TABLE members ADD COLUMN rejoin_asked_at TEXT;
-- The last weekly reminder of what they still owe.
ALTER TABLE members ADD COLUMN left_reminded_at TEXT;
