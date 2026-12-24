-- A group that moved to the website of all groups is still open at the address it had (groupEnv.ts). Browsers
-- that turned push on there belong to that address: signed with the group's own keys, with that address's pages.
CREATE TABLE IF NOT EXISTS push_old_address (
  endpoint TEXT PRIMARY KEY   -- as in push_subscriptions
);
