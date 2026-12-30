-- 带称号的点赞 (Ke Li 2026-12-30): the 称号 a like may carry (救球王 …, LIKE_TITLES in src/shared/rules.ts),
-- one or none each. Anonymous like the like itself: who got it sees how many of each, never from whom.
-- A row counts only beside its row in `likes`; it points at no table, so an older release, which doesn't
-- know it, can still take back a like or delete an event or a member (it may be set aside, see
-- scripts/rollback-safe-migrations.json).
CREATE TABLE IF NOT EXISTS like_titles (
  event_id    INTEGER NOT NULL,
  from_member TEXT NOT NULL,
  to_member   TEXT NOT NULL,
  title       TEXT NOT NULL,
  PRIMARY KEY (event_id, from_member, to_member)
);
