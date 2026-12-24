-- 网站管理员 (Ke Li 2026-12-24): named by the 超级管理员 like a 审核员, and all a 审核员 is; also changes
-- 全站设置 and stops a group or opens it again. Deletes nothing and names nobody. One row a person:
-- 'reviewer' or 'admin'.
ALTER TABLE reviewers ADD COLUMN role TEXT NOT NULL DEFAULT 'reviewer';
