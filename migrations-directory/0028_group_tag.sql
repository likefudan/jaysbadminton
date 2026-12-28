-- The colour of a group's mark on its events' cards (src/shared/groupTags.ts), as its Owner picked it in
-- the group's 设置: one of the tag colours' ids, or null for the one its number gives it in turn. Kept
-- here too, as the group's name and look are, because 活动 lists every group of an account from here.
ALTER TABLE groups ADD COLUMN tag TEXT;
