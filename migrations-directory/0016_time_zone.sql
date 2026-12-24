-- 每群一个时区 (Ke Li 2026-12-24): the IANA name of the zone a group's dates and clock times are in,
-- chosen in the application and changed later by its Owner. NULL is Pacific time, which every group
-- made before this had.
ALTER TABLE groups ADD COLUMN time_zone TEXT;
ALTER TABLE applications ADD COLUMN time_zone TEXT;
