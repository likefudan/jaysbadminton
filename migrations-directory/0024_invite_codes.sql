-- 邀请码 (Ke Li 2026-12-26): a group is joined only with a code someone in it gave, typed or scanned
-- (the QR code is the website's one join address with the code in it). A new code a day, made when
-- someone in the group first opens 邀请 that day; each is good until the end of `ends_on`, a date in
-- the group's own time zone, so yesterday's picture in a chat still works. Nothing here says who
-- shared a code or who came in with it.
CREATE TABLE invite_codes (
  code         TEXT PRIMARY KEY,        -- 8 of src/shared/invite.ts's letters and digits
  group_id     TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  made_on      TEXT NOT NULL,           -- the day it is the group's code of, YYYY-MM-DD in the group's zone
  ends_on      TEXT NOT NULL,           -- its last day
  made_at      TEXT NOT NULL,
  revoked_at   TEXT                     -- 让所有旧码立刻失效
);
CREATE INDEX invite_codes_group ON invite_codes (group_id, made_on);

-- Wrong codes an account typed of late, so that nobody finds a group by trying: only when each was, and
-- gone after a day.
CREATE TABLE invite_tries (
  account_id   TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  at           TEXT NOT NULL
);
CREATE INDEX invite_tries_account ON invite_tries (account_id, at);
