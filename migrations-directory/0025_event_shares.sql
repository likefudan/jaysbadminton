-- 分享活动 (Ke Li 2026-12-26): one event shown to people who are not in its group, by a link of its
-- own. The token is random and says nothing of the group or the event; it is made the first time
-- someone in the group opens 分享 on the event, stays the same until the event ends, and then leads
-- nowhere. Kept in the directory because the link has to find its group. Nothing here says who shared
-- it or who opened it.
CREATE TABLE event_shares (
  token        TEXT PRIMARY KEY,        -- 12 of src/shared/invite.ts's letters and digits
  group_id     TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  event_id     INTEGER NOT NULL,        -- the event's id in its group's own database
  ends_at      TEXT NOT NULL,           -- the event's end when last shared: old rows are tidied by it
  made_at      TEXT NOT NULL,
  ended_at     TEXT,                    -- 让分享链接失效: whoever runs the event ended it
  UNIQUE (group_id, event_id)
);

-- How often a link was opened in an hour, so that one passed around cannot be read without end by a
-- script: a number only, gone after a day.
CREATE TABLE event_share_views (
  token        TEXT NOT NULL REFERENCES event_shares (token) ON DELETE CASCADE,
  hour         TEXT NOT NULL,           -- YYYY-MM-DDTHH (UTC)
  n            INTEGER NOT NULL,
  PRIMARY KEY (token, hour)
);
