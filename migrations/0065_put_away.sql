-- 收起 (Ke Li 2026-12-29): a 刚打完 event stays on top for a day or as long as likes may be given; a member
-- who is done with it sooner puts it away, into 历史活动. A row is that choice; no row, it stays its time.
-- Rows go with their member (erase.ts) and their event (events.ts), and once the event's time on top is over.
CREATE TABLE IF NOT EXISTS put_away (
  member_id TEXT NOT NULL REFERENCES members (id),
  event_id  INTEGER NOT NULL REFERENCES events (id),
  PRIMARY KEY (member_id, event_id)
);
