-- The host a group had as a website of its own, e.g. "sbbc.example.com": it is still open there too (groupEnv.ts).
ALTER TABLE groups ADD COLUMN old_host TEXT;
CREATE UNIQUE INDEX groups_old_host ON groups (old_host) WHERE old_host IS NOT NULL;
