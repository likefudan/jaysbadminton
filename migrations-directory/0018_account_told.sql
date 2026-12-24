-- When the reviewers were last emailed about an application of this account: at most once an hour,
-- however often it applies, changes what waits or takes it back and applies again.
ALTER TABLE accounts ADD COLUMN told_at TEXT;
