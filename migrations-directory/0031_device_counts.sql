-- 管理 › 系统和浏览器 (Ke Li 2026-12-29: 只记总数): how many browsers opened the website in a day, by kind.
-- A number per kind and day only: no account, no member, no address, not the browser's own words.
-- A browser is counted once a day (a cookie that holds the day). Gone after 90 days (tidy.ts).
CREATE TABLE device_counts (
  day      TEXT NOT NULL,     -- YYYY-MM-DD (UTC)
  os       TEXT NOT NULL,     -- one of devices.ts's names: iOS, Android, …
  browser  TEXT NOT NULL,     -- likewise: Safari, Chrome, WeChat, …
  version  TEXT NOT NULL,     -- digits: on iOS the system's, elsewhere the browser engine's; '' unknown
  n        INTEGER NOT NULL,
  PRIMARY KEY (day, os, browser, version)
);
