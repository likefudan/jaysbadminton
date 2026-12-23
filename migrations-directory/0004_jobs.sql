-- When a group's regular jobs (reminders, archiving: src/worker/jobs.ts) are due next; '' is at once.
ALTER TABLE groups ADD COLUMN jobs_at TEXT NOT NULL DEFAULT '';
CREATE INDEX groups_jobs ON groups (jobs_at);
