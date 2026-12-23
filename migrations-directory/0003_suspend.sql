-- The 超级管理员 can stop a group (Ke Li 2026-12-23): its pages and API answer nothing until resumed.
-- Its data stays as it is.
ALTER TABLE groups ADD COLUMN suspended_at TEXT;
