-- 群通知 (Ke Li 2026-12-31): what the Owner or an admin tells everyone in the group: a title, the text,
-- up to four pictures, and until when it stands on top of 今天 and 活动. After that it is among 历史活动,
-- and half a year later it is deleted with its pictures (notices.ts). The pictures are files
-- (the website's bucket); `pictures` lists their names, a JSON array. Only added tables, and no older
-- release reads them (scripts/rollback-safe-migrations.json).
CREATE TABLE IF NOT EXISTS notices (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  pictures   TEXT NOT NULL DEFAULT '[]',
  show_until TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL
);
