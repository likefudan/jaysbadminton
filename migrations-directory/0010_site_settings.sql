-- 全站设置 (Ke Li 2026-12-24): what the 超级管理员 sets once for every group on the website, in 管理.
-- AI 模型 and AI 上限 moved here from each group's own 设置 (src/worker/siteSettings.ts).
CREATE TABLE site_settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
-- A group's own AI limit, photos a day: NULL as the site's, 0 with the AI off, else its own number.
ALTER TABLE groups ADD COLUMN ai_cap INTEGER;
