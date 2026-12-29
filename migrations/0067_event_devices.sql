-- 活动的「系统」卡片 (Ke Li 2026-12-29: 「目的是知道比如安卓那边出问题了」): for each event and each kind of
-- system, how often its page was opened, how often the event then showed, and how many signed up.
-- Numbers only: no member, no browser, no version. A browser counts once per event (a mark it keeps
-- itself). Rows go with their event (events.ts) and 90 days after it ended (tidy.ts).
CREATE TABLE IF NOT EXISTS event_devices (
  event_id INTEGER NOT NULL REFERENCES events (id),
  os       TEXT NOT NULL,     -- ios / android / desktop / other (eventDevices.ts)
  stage    TEXT NOT NULL,     -- opened / shown / signed
  n        INTEGER NOT NULL,
  PRIMARY KEY (event_id, os, stage)
);
