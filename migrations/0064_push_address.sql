-- At the address a group had as a website of its own, the whole website can be shown: Rally and every group
-- (oldAddress.ts). A browser there has one subscription for all of them, made with that address's own keys.
-- Each group it is turned on for keeps here which address that is, to sign its pushes with those keys.
CREATE TABLE IF NOT EXISTS push_address (
  endpoint TEXT PRIMARY KEY,  -- as in push_subscriptions
  host TEXT NOT NULL          -- "jaysbadminton.llmat.dev"
);
