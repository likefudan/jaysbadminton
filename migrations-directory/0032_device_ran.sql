-- 管理 › 系统和浏览器, 「没跑起来」 (Ke Li 2026-12-29): of the browsers counted as having opened the website,
-- how many then said that the app really started. The rest got the page and showed nothing of it.
ALTER TABLE device_counts ADD COLUMN ran INTEGER NOT NULL DEFAULT 0;
