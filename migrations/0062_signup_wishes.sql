-- 分享活动 (Ke Li 2026-12-26): someone who came by an event's share link and has to wait for the
-- group's review asked to be signed up for that event. Once they are approved they are signed up, if
-- sign-up is still open; either way the row goes then.
CREATE TABLE signup_wishes (
  member_id    TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  event_id     INTEGER NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  made_at      TEXT NOT NULL,
  PRIMARY KEY (member_id, event_id)
);
