-- 推送通知 by kind (src/shared/pushKinds.ts): the kinds a member turned off, in this group. No row = on.
CREATE TABLE IF NOT EXISTS push_off (
  member_id TEXT NOT NULL,
  kind TEXT NOT NULL,  -- "event", "join", …
  PRIMARY KEY (member_id, kind)
);
