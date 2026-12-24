-- 群概况 (Ke Li 2026-12-24): each group's own figures as JSON (src/shared/figures.ts), sent here by its
-- regular jobs, so 管理 can look at every group without opening any of their databases.
ALTER TABLE groups ADD COLUMN figures TEXT;
ALTER TABLE groups ADD COLUMN figures_at TEXT;
