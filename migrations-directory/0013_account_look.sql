-- 外观 is one's own, the same in Rally and every group (Ke Li 2026-12-24), and goes with the account
-- to another phone or computer: {"theme": "minimal-ocean" | null, "mode": "auto" | "light" | "dark",
-- "at": when it was picked, in ms}. NULL until someone picks.
ALTER TABLE accounts ADD COLUMN look TEXT;
