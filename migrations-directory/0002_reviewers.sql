-- 审核员 (Ke Li 2026-12-23): decide applications to start a group, and nothing else. The 超级管理员
-- (SUPER_ADMIN_EMAIL) names them by the email of their Google account, before they ever sign in.
CREATE TABLE reviewers (
  email        TEXT PRIMARY KEY,       -- lower case
  added_at     TEXT NOT NULL
);

-- Who decided an application: their email, kept as it was even if they are no longer a 审核员.
ALTER TABLE applications ADD COLUMN decided_by TEXT;
