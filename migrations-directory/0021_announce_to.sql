-- Who each announcement to the Owners went to (Ke Li 2026-12-25: 「应该记录一下发给了哪些人、邮箱，这样才
-- 可以查证」). One row per address, and one per group whose Owner has no address to write to. Read by the
-- 超级管理员 only, and deleted with the announcement's row in manage_log (tidy.ts, 2 years).
CREATE TABLE announce_to (
  log_id  INTEGER NOT NULL,          -- manage_log.id of the announcement
  email   TEXT NOT NULL,             -- '' where a group's Owner has none
  groups  TEXT NOT NULL,             -- the names of the groups this Owner has, as they were then
  result  TEXT NOT NULL              -- 'unknown' until the email service answers, then 'sent' or 'failed';
                                     -- 'none': no address
);
CREATE INDEX announce_to_log ON announce_to (log_id);
